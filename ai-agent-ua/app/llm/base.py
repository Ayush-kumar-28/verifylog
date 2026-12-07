"""Abstract interface and shared exceptions for LLM providers."""

from abc import ABC, abstractmethod
from typing import TypeVar

from pydantic import BaseModel

T = TypeVar("T", bound=BaseModel)


class LLMConfigurationError(RuntimeError):
    """Raised when the configured LLM provider is missing required settings (e.g., API key)."""


class LLMGenerationError(RuntimeError):
    """Raised when an LLM call fails or returns unparseable structured output."""


class LLMClient(ABC):
    """Vendor-agnostic interface for structured JSON generation."""

    @abstractmethod
    async def generate_structured(
        self,
        system_prompt: str,
        user_prompt: str,
        response_schema: type[T],
    ) -> T:
        """Generate a response conforming strictly to the given Pydantic model."""
