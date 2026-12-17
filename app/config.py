import os
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Settings:
    host: str = os.getenv("ML_HOST", "127.0.0.1")
    port: int = int(os.getenv("ML_PORT", "8001"))
    embedding_backend: str = os.getenv("ML_EMBEDDING_BACKEND", "auto").strip().lower()
    embedding_model: str = os.getenv("ML_EMBEDDING_MODEL", "all-MiniLM-L6-v2")
    intent_confidence_threshold: float = float(os.getenv("ML_INTENT_THRESHOLD", "0.78"))
    model_dir: Path = Path(os.getenv("ML_MODEL_DIR", "data/ml_models"))


settings = Settings()
