"""Application configuration loaded from environment variables (.env)."""

from functools import lru_cache
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Central configuration for the VerifiedLog AI Service."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "VerifiedLog AI Service"
    app_version: str = "0.1.0"
    app_env: Literal["development", "production", "test"] = "development"
    log_level: str = "INFO"
    port: int = 8001
    cors_origins: str = "http://localhost:3000,http://localhost:5000,http://localhost:5173"

    # LLM settings
    llm_provider: Literal["gemini", "openai"] = "gemini"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"

    openai_api_key: str = ""
    openai_model: str = "gpt-4o-mini"
    openai_base_url: str = ""

    # Storage settings
    storage_backend: Literal["sqlite", "memory"] = "sqlite"
    sqlite_db_path: str = "data/verifiedlog_ai.db"

    # Project Understanding Agent settings
    max_clarification_rounds: int = Field(default=4, ge=1, le=10)

    @property
    def cors_origin_list(self) -> list[str]:
        """Parse comma-separated CORS origins into a clean list."""
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    """Return a cached Settings instance."""
    return Settings()
