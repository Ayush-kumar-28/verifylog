"""Factory for creating the configured LLMClient."""

from app.core.config import Settings
from app.llm.base import LLMClient, LLMConfigurationError
from app.llm.gemini_client import GeminiLLMClient
from app.llm.openai_client import OpenAILLMClient


def create_llm_client(settings: Settings) -> LLMClient:
    """Instantiate the LLM client selected in application settings."""
    if settings.llm_provider == "gemini":
        return GeminiLLMClient(
            api_key=settings.gemini_api_key,
            model=settings.gemini_model,
        )
    if settings.llm_provider == "openai":
        return OpenAILLMClient(
            api_key=settings.openai_api_key,
            model=settings.openai_model,
            base_url=settings.openai_base_url,
        )
    raise LLMConfigurationError(f"Unsupported LLM provider: {settings.llm_provider}")
