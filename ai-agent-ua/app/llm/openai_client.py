"""OpenAI (and OpenAI-compatible) implementation of LLMClient."""

import json
import logging
from typing import TypeVar

from openai import AsyncOpenAI
from pydantic import BaseModel

from app.llm.base import LLMClient, LLMConfigurationError, LLMGenerationError

logger = logging.getLogger(__name__)
T = TypeVar("T", bound=BaseModel)


class OpenAILLMClient(LLMClient):
    """Structured output client for OpenAI, Groq, OpenRouter, or compatible APIs."""

    def __init__(
        self,
        api_key: str,
        model: str = "gpt-4o-mini",
        base_url: str = "",
    ) -> None:
        if not api_key or api_key == "your_openai_api_key_here":
            raise LLMConfigurationError(
                "OPENAI_API_KEY is not configured. Please set it in your .env file."
            )
        client_kwargs: dict[str, str] = {"api_key": api_key}
        if base_url:
            client_kwargs["base_url"] = base_url
        self._client = AsyncOpenAI(**client_kwargs)
        self._model = model
        self._is_custom_base_url = bool(base_url)

    async def generate_structured(
        self,
        system_prompt: str,
        user_prompt: str,
        response_schema: type[T],
    ) -> T:
        if not self._is_custom_base_url:
            return await self._parse_native(system_prompt, user_prompt, response_schema)
        return await self._parse_json_object(system_prompt, user_prompt, response_schema)

    async def _parse_native(
        self,
        system_prompt: str,
        user_prompt: str,
        response_schema: type[T],
    ) -> T:
        """Use OpenAI's native structured outputs endpoint."""
        try:
            completion = await self._client.beta.chat.completions.parse(
                model=self._model,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                response_format=response_schema,
                temperature=0.2,
            )
            parsed = completion.choices[0].message.parsed
            if parsed is None:
                raise LLMGenerationError("OpenAI returned no parsed structured output.")
            return parsed
        except LLMGenerationError:
            raise
        except Exception as exc:
            logger.exception("OpenAI structured parse failed")
            raise LLMGenerationError(f"OpenAI API error: {exc}") from exc

    async def _parse_json_object(
        self,
        system_prompt: str,
        user_prompt: str,
        response_schema: type[T],
    ) -> T:
        """Fallback JSON-object mode for OpenAI-compatible endpoints (Groq, OpenRouter)."""
        schema_json = json.dumps(response_schema.model_json_schema(), indent=2)
        enriched_system_prompt = (
            f"{system_prompt}\n\n"
            "Return ONLY a valid JSON object matching this JSON Schema:\n"
            f"{schema_json}"
        )
        try:
            completion = await self._client.chat.completions.create(
                model=self._model,
                messages=[
                    {"role": "system", "content": enriched_system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                response_format={"type": "json_object"},
                temperature=0.2,
            )
            content = completion.choices[0].message.content or ""
            return response_schema.model_validate_json(content)
        except Exception as exc:
            logger.exception("OpenAI-compatible JSON generation failed")
            raise LLMGenerationError(f"OpenAI-compatible API error: {exc}") from exc
