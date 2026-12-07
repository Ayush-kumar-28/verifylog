"""Google Gemini implementation of LLMClient using the google-genai SDK."""

import logging
from typing import TypeVar

from google import genai
from google.genai import types
from pydantic import BaseModel

from app.llm.base import LLMClient, LLMConfigurationError, LLMGenerationError

logger = logging.getLogger(__name__)
T = TypeVar("T", bound=BaseModel)


class GeminiLLMClient(LLMClient):
    """Structured output client backed by Google Gemini."""

    def __init__(self, api_key: str, model: str = "gemini-3.5-flash-lite") -> None:
        if not api_key or api_key == "your_gemini_api_key_here":
            raise LLMConfigurationError(
                "GEMINI_API_KEY is not configured. Please set it in your .env file."
            )
        self._client = genai.Client(api_key=api_key)
        self._model = model

    async def generate_structured(
        self,
        system_prompt: str,
        user_prompt: str,
        response_schema: type[T],
    ) -> T:
        try:
            response = await self._client.aio.models.generate_content(
                model=self._model,
                contents=user_prompt,
                config=types.GenerateContentConfig(
                    system_instruction=system_prompt,
                    response_mime_type="application/json",
                    response_schema=response_schema,
                    temperature=0.2,
                ),
            )
        except Exception as exc:
            logger.exception("Gemini API call failed")
            raise LLMGenerationError(f"Gemini API error: {exc}") from exc

        if getattr(response, "parsed", None) is not None:
            parsed = response.parsed
            if isinstance(parsed, response_schema):
                return parsed
            return response_schema.model_validate(parsed)

        if getattr(response, "text", None):
            try:
                return response_schema.model_validate_json(response.text)
            except Exception as exc:
                raise LLMGenerationError(
                    f"Gemini returned invalid JSON for {response_schema.__name__}: {exc}"
                ) from exc

        raise LLMGenerationError("Gemini returned an empty response.")
