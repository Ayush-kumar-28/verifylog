from __future__ import annotations

import time
from urllib.parse import urlparse
from app.models.embeddings import SemanticEmbedder


def _is_valid_http_url(value: object) -> bool:
    if not isinstance(value, str):
        return False
    raw = value.strip()
    if not raw:
        return False
    try:
        parsed = urlparse(raw)
        return parsed.scheme in ("http", "https") and bool(parsed.netloc)
    except Exception:
        return False


class VerificationTriage:
    """Fast semantic similarity triage for milestone proof-of-work pre-checks."""

    def __init__(self, embedder: SemanticEmbedder):
        self.embedder = embedder

    def triage(self, payload: dict) -> dict:
        start = time.perf_counter()
        milestone = payload.get("milestone") or {}
        submission = payload.get("submission") or {}
        prior_logs = payload.get("priorWorkLogs") or []

        criteria = [
            str(c).strip()
            for c in (milestone.get("acceptanceCriteria") or milestone.get("deliverables") or [])
            if str(c).strip()
        ]
        if not criteria:
            criteria = [str(milestone.get("title") or "Milestone deliverable")]

        prior_links = [
            u
            for log in prior_logs
            if isinstance(log, dict)
            for u in (log.get("deliverableLinks") or [])
        ]
        links = [
            str(u).strip()
            for u in ([*(submission.get("deliverableLinks") or []), *prior_links])
            if _is_valid_http_url(u)
        ]

        prior_files = [
            f
            for log in prior_logs
            if isinstance(log, dict)
            for f in (log.get("attachedFiles") or [])
        ]
        files = [
            str(f.get("name") or "").strip()
            for f in ([*(submission.get("attachedFiles") or []), *prior_files])
            if isinstance(f, dict) and str(f.get("name") or "").strip()
        ]

        prior_text = " ".join(
            f"{log.get('summary') or ''} {log.get('evidenceNotes') or ''}"
            for log in prior_logs
            if isinstance(log, dict)
        ).strip()

        evidence_corpus = " ".join(
            [
                str(submission.get("summary") or ""),
                str(submission.get("evidenceNotes") or ""),
                " ".join(links),
                " ".join(files),
                prior_text,
            ]
        ).strip()

        sims = self.embedder.similarity_against_many(evidence_corpus, criteria)
        has_artifact = len(links) > 0 or len(files) > 0
        evidence_len = (
            len(str(submission.get("summary") or "").strip())
            + len(str(submission.get("evidenceNotes") or "").strip())
            + len(prior_text)
        )

        # Normalized L2 TF-IDF cosine tends to be slightly lower than unnormalized FeatureUnion dot products
        sim_threshold = 0.14 if self.embedder.backend_name == "tfidf-word-char" else 0.22

        checklist = []
        met_count = 0
        for criterion, sim in zip(criteria, sims):
            met = bool(sim >= sim_threshold and (has_artifact or evidence_len >= 60))
            if met:
                met_count += 1
            checklist.append(
                {
                    "criterion": criterion,
                    "met": met,
                    "similarity": round(float(sim), 4),
                    "evidence": (
                        f"Semantic alignment {int(round(sim * 100))}% across notes/artifacts."
                        if met
                        else "Low semantic evidence match or missing verifiable link/file."
                    ),
                }
            )

        ratio = met_count / max(1, len(criteria))
        avg_sim = sum(sims) / max(1, len(sims))
        artifact_bonus = 18.0 if has_artifact else 0.0
        detail_bonus = 12.0 if evidence_len >= 80 else (5.0 if evidence_len >= 30 else 0.0)
        raw_score = ratio * 55.0 + min(1.0, avg_sim * 2.5) * 15.0 + artifact_bonus + detail_bonus
        ml_score = int(round(max(10.0, min(98.0, raw_score))))

        if ml_score >= 80 and met_count == len(criteria) and has_artifact:
            verdict = "PASS"
        elif ml_score >= 45:
            verdict = "NEEDS_REVISION"
        else:
            verdict = "INCOMPLETE"

        # Borderline cases should still be audited by the Cloud LLM
        needs_llm_audit = bool(35 <= ml_score < 84 or (ml_score >= 80 and not has_artifact))
        latency_ms = round((time.perf_counter() - start) * 1000.0, 2)

        return {
            "mlScore": ml_score,
            "verdict": verdict,
            "checklist": checklist,
            "needsLlmAudit": needs_llm_audit,
            "backend": self.embedder.backend_name,
            "latencyMs": latency_ms,
        }
