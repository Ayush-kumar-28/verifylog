from __future__ import annotations

import os

os.environ.setdefault("LOKY_MAX_CPU_COUNT", str(os.cpu_count() or 4))

from contextlib import asynccontextmanager
from typing import Any
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from app.config import settings
from app.models.embeddings import SemanticEmbedder
from app.models.intent_router import IntentRouter
from app.models.semantic_matcher import SemanticMatcher
from app.models.team_estimator import TeamEstimator
from app.models.verification_triage import VerificationTriage


class IntentClassifyRequest(BaseModel):
    text: str
    historyLen: int = 0
    responseType: str = "NEXT_QUESTION"
    sessionStatus: str = "IN_DISCOVERY"


class IntentTrainExample(BaseModel):
    text: str
    intent: str


class IntentTrainRequest(BaseModel):
    examples: list[IntentTrainExample] = Field(min_length=2)


class MatchingRankRequest(BaseModel):
    projectBrief: dict[str, Any] = Field(default_factory=dict)
    candidates: list[dict[str, Any]] = Field(default_factory=list)


class TeamPredictRequest(BaseModel):
    platforms: list[str] = Field(default_factory=lambda: ["website"])
    coreFeatures: list[str] = Field(default_factory=list)
    recommendedSkills: list[str] = Field(default_factory=list)
    totalBudget: float | None = None
    detectedProjectTracks: dict[str, Any] = Field(default_factory=dict)


class VerificationTriageRequest(BaseModel):
    milestone: dict[str, Any] = Field(default_factory=dict)
    submission: dict[str, Any] = Field(default_factory=dict)
    priorWorkLogs: list[dict[str, Any]] = Field(default_factory=list)


class ModelRegistry:
    def __init__(self) -> None:
        self.embedder: SemanticEmbedder | None = None
        self.intent_router: IntentRouter | None = None
        self.semantic_matcher: SemanticMatcher | None = None
        self.team_estimator: TeamEstimator | None = None
        self.verification_triage: VerificationTriage | None = None

    def ensure_loaded(self) -> None:
        if self.embedder is not None:
            return
        model_dir = settings.model_dir
        self.embedder = SemanticEmbedder(
            backend=settings.embedding_backend,
            model_name=settings.embedding_model,
        )
        self.intent_router = IntentRouter(
            model_path=model_dir / "intent_router.joblib",
            confidence_threshold=settings.intent_confidence_threshold,
        )
        self.semantic_matcher = SemanticMatcher(
            embedder=self.embedder,
            model_path=model_dir / "matcher_ranker.joblib",
        )
        self.team_estimator = TeamEstimator(
            model_path=model_dir / "team_estimator.joblib",
        )
        self.verification_triage = VerificationTriage(embedder=self.embedder)

        # Warm up prediction paths at startup so first HTTP request is < 10 ms
        self.intent_router.predict("warmup", history_len=1)
        self.team_estimator.predict({"platforms": ["website"]})
        self.semantic_matcher.rank(
            {
                "projectBrief": {"projectTitle": "Warmup", "recommendedSkills": ["React"]},
                "candidates": [
                    {
                        "freelancerProfileId": "warmup",
                        "deterministicScore": 70,
                        "profile": {"headline": "Developer", "skills": ["React"]},
                    }
                ],
            }
        )


registry = ModelRegistry()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    registry.ensure_loaded()
    yield


app = FastAPI(
    title="VerifyLog Hybrid ML Microservice",
    version="0.2.0",
    lifespan=lifespan,
)


@app.get("/health")
def health() -> dict[str, Any]:
    registry.ensure_loaded()
    assert registry.embedder is not None
    assert registry.semantic_matcher is not None
    return {
        "status": "ok",
        "service": "verifiedlog-ml",
        "embeddingBackend": registry.embedder.backend_name,
        "matcherBackend": registry.semantic_matcher.ranker_backend,
        "intentThreshold": settings.intent_confidence_threshold,
    }


@app.post("/v1/intent/classify")
def classify_intent(req: IntentClassifyRequest) -> dict[str, Any]:
    registry.ensure_loaded()
    assert registry.intent_router is not None
    return registry.intent_router.predict(
        text=req.text,
        history_len=req.historyLen,
        response_type=req.responseType,
        session_status=req.sessionStatus,
    )


@app.post("/v1/intent/train")
def train_intent(req: IntentTrainRequest) -> dict[str, Any]:
    registry.ensure_loaded()
    assert registry.intent_router is not None
    try:
        result = registry.intent_router.train(
            [(ex.text, ex.intent) for ex in req.examples],
            persist=True,
        )
    except ValueError as err:
        raise HTTPException(status_code=400, detail=str(err)) from err
    return {"status": "trained", **result}


@app.post("/v1/matching/rank")
def rank_candidates(req: MatchingRankRequest) -> dict[str, Any]:
    registry.ensure_loaded()
    assert registry.semantic_matcher is not None
    return registry.semantic_matcher.rank(req.model_dump())


@app.post("/v1/team/predict")
def predict_team(req: TeamPredictRequest) -> dict[str, Any]:
    registry.ensure_loaded()
    assert registry.team_estimator is not None
    return registry.team_estimator.predict(req.model_dump())


@app.post("/v1/verification/triage")
def triage_verification(req: VerificationTriageRequest) -> dict[str, Any]:
    registry.ensure_loaded()
    assert registry.verification_triage is not None
    return registry.verification_triage.triage(req.model_dump())
