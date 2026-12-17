from __future__ import annotations

from pathlib import Path
import time
import joblib
import numpy as np
from sklearn.ensemble import HistGradientBoostingRegressor

from app.models.embeddings import SemanticEmbedder


def _build_ranker_model():
    try:
        from lightgbm import LGBMRegressor  # type: ignore

        return LGBMRegressor(
            n_estimators=60,
            learning_rate=0.08,
            max_depth=4,
            random_state=42,
            verbose=-1,
        ), "lightgbm"
    except Exception:
        return HistGradientBoostingRegressor(
            max_iter=60,
            learning_rate=0.08,
            max_depth=4,
            random_state=42,
        ), "sklearn-hist-gbdt"


def _synthetic_training_data() -> tuple[np.ndarray, np.ndarray]:
    rng = np.random.default_rng(42)
    n = 600
    det_score = rng.uniform(25, 95, n)
    skill_score = rng.uniform(10, 100, n)
    rate_score = rng.uniform(20, 100, n)
    avail_score = rng.uniform(40, 100, n)
    sem_sim = rng.uniform(0.0, 0.95, n)
    exp_years = rng.uniform(0, 12, n)
    has_portfolio = rng.integers(0, 2, n)
    has_github = rng.integers(0, 2, n)

    X = np.column_stack(
        [
            det_score,
            skill_score,
            rate_score,
            avail_score,
            sem_sim,
            exp_years,
            has_portfolio,
            has_github,
        ]
    )
    # Calibrated residual adjustment around deterministic score (-8 .. +8)
    delta = (
        (sem_sim - 0.35) * 14.0
        + (avail_score - 70.0) * 0.04
        + (exp_years - 3.0) * 0.35
        + has_portfolio * 1.0
        + has_github * 1.0
    )
    y = np.clip(det_score + np.clip(delta, -8.0, 8.0), 15.0, 99.0)
    return X, y


class SemanticMatcher:
    """
    Hybrid semantic embedding + GBDT candidate ranker.
    Uses sentence-transformers + LightGBM if installed; falls back cleanly to
    scikit-learn TF-IDF cosine + HistGradientBoostingRegressor.
    """

    def __init__(self, embedder: SemanticEmbedder, model_path: Path):
        self.embedder = embedder
        self.model_path = model_path
        self.ranker = None
        self.ranker_backend = "sklearn-hist-gbdt"
        self._load_or_train()

    def _load_or_train(self) -> None:
        if self.model_path.exists():
            try:
                bundle = joblib.load(self.model_path)
                if isinstance(bundle, dict) and "model" in bundle:
                    self.ranker = bundle["model"]
                    self.ranker_backend = str(bundle.get("backend", "sklearn-hist-gbdt"))
                    return
            except Exception:
                pass
        X, y = _synthetic_training_data()
        model, backend = _build_ranker_model()
        model.fit(X, y)
        self.ranker = model
        self.ranker_backend = backend
        self.model_path.parent.mkdir(parents=True, exist_ok=True)
        joblib.dump({"model": model, "backend": backend}, self.model_path)

    def rank(self, payload: dict) -> dict:
        start = time.perf_counter()
        candidates = payload.get("candidates") or []
        if not candidates:
            return {
                "rankings": [],
                "backend": f"{self.embedder.backend_name}+{self.ranker_backend}",
                "latencyMs": 0.0,
            }

        brief = payload.get("projectBrief") or {}
        role = brief.get("targetTeamRole") or {}
        query_parts = [
            str(brief.get("projectTitle") or ""),
            str(brief.get("summary") or ""),
            " ".join(str(s) for s in (brief.get("recommendedSkills") or [])),
            str(role.get("title") or ""),
            str(role.get("responsibilities") or ""),
        ]
        query_text = " ".join(p for p in query_parts if p).strip()

        candidate_texts = []
        for c in candidates:
            prof = c.get("profile") or {}
            text = " ".join(
                [
                    str(prof.get("headline") or ""),
                    str(prof.get("bio") or ""),
                    " ".join(str(s) for s in (prof.get("skills") or [])),
                ]
            ).strip()
            candidate_texts.append(text)

        sims = self.embedder.similarity_against_many(query_text, candidate_texts)

        features = []
        for c, sim in zip(candidates, sims):
            prof = c.get("profile") or {}
            features.append(
                [
                    float(c.get("deterministicScore") or 50.0),
                    float(c.get("skillScore") or 50.0),
                    float(c.get("rateFitScore") or 50.0),
                    float(c.get("availabilityScore") or 50.0),
                    float(sim),
                    float(prof.get("experienceYears") or 0.0),
                    1.0 if prof.get("hasPortfolio") else 0.0,
                    1.0 if prof.get("hasGithub") else 0.0,
                ]
            )

        assert self.ranker is not None
        preds = self.ranker.predict(np.asarray(features, dtype=np.float32))

        rankings = []
        for c, sim, pred in zip(candidates, sims, preds):
            det = float(c.get("deterministicScore") or 50.0)
            bounded = int(round(max(max(15.0, det - 8.0), min(min(99.0, det + 8.0), float(pred)))))
            matched = c.get("matchedSkills") or []
            highlights = []
            if matched:
                highlights.append(f"Skills fit: {', '.join(str(s) for s in matched[:3])}")
            highlights.append(f"Semantic brief alignment: {int(round(sim * 100))}%")
            if c.get("availabilitySummary"):
                highlights.append(str(c["availabilitySummary"]))

            rankings.append(
                {
                    "freelancerProfileId": c.get("freelancerProfileId"),
                    "adjustedScore": bounded,
                    "semanticSimilarity": round(float(sim), 4),
                    "fitHighlights": highlights[:3],
                }
            )

        rankings.sort(key=lambda r: r["adjustedScore"], reverse=True)
        latency_ms = round((time.perf_counter() - start) * 1000.0, 2)
        return {
            "rankings": rankings,
            "backend": f"{self.embedder.backend_name}+{self.ranker_backend}",
            "latencyMs": latency_ms,
        }
