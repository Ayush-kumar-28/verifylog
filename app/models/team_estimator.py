from __future__ import annotations

from pathlib import Path
import time
import joblib
import numpy as np
from sklearn.linear_model import LogisticRegression


class TeamEstimator:
    """Fast tabular ML classifier predicting SINGLE vs TEAM staffing mode."""

    def __init__(self, model_path: Path):
        self.model_path = model_path
        self.model: LogisticRegression | None = None
        self._load_or_train()

    def _load_or_train(self) -> None:
        if self.model_path.exists():
            try:
                loaded = joblib.load(self.model_path)
                if isinstance(loaded, LogisticRegression):
                    self.model = loaded
                    return
            except Exception:
                pass

        rng = np.random.default_rng(7)
        n = 500
        platform_count = rng.integers(1, 3, n)
        has_mobile = (platform_count > 1).astype(int) | rng.integers(0, 2, n)
        feature_count = rng.integers(2, 14, n)
        skill_count = rng.integers(2, 12, n)
        budget = rng.uniform(800, 35000, n)
        needs_ai = rng.integers(0, 2, n)
        needs_design = rng.integers(0, 2, n)
        needs_devops = rng.integers(0, 2, n)

        X = np.column_stack(
            [
                platform_count,
                has_mobile,
                feature_count,
                skill_count,
                np.log1p(budget),
                needs_ai,
                needs_design,
                needs_devops,
            ]
        )
        complexity = (
            (platform_count >= 2).astype(float) * 2.2
            + has_mobile * 0.9
            + (feature_count >= 6).astype(float) * 1.4
            + (skill_count >= 6).astype(float) * 0.8
            + (budget >= 6000).astype(float) * 1.2
            + needs_ai * 0.7
            + needs_design * 0.6
            + needs_devops * 0.7
        )
        y = (complexity >= 2.8).astype(int)  # 1 = TEAM, 0 = SINGLE

        clf = LogisticRegression(max_iter=400)
        clf.fit(X, y)
        self.model = clf
        self.model_path.parent.mkdir(parents=True, exist_ok=True)
        joblib.dump(clf, self.model_path)

    def predict(self, payload: dict) -> dict:
        start = time.perf_counter()
        assert self.model is not None

        platforms = payload.get("platforms") or ["website"]
        features = payload.get("coreFeatures") or []
        skills = payload.get("recommendedSkills") or []
        budget = float(payload.get("totalBudget") or 3500.0)
        tracks = payload.get("detectedProjectTracks") or {}

        vec = np.asarray(
            [
                [
                    float(len(platforms)),
                    1.0 if "mobile_app" in platforms or tracks.get("mobileApp") else 0.0,
                    float(len(features)),
                    float(len(skills)),
                    float(np.log1p(max(0.0, budget))),
                    1.0 if tracks.get("aiMl") else 0.0,
                    1.0 if tracks.get("explicitUiUxDesign") else 0.0,
                    1.0 if tracks.get("explicitQaDevops") else 0.0,
                ]
            ],
            dtype=np.float32,
        )
        probs = self.model.predict_proba(vec)[0]
        team_prob = float(probs[1])
        mode = "TEAM" if team_prob >= 0.5 else "SINGLE"
        confidence = team_prob if mode == "TEAM" else float(probs[0])
        latency_ms = round((time.perf_counter() - start) * 1000.0, 2)

        return {
            "recommendedMode": mode,
            "teamProbability": round(team_prob, 4),
            "confidence": round(confidence, 4),
            "backend": "sklearn-logreg",
            "latencyMs": latency_ms,
        }
