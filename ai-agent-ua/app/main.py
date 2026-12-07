"""FastAPI application entrypoint for the VerifiedLog AI Service."""

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.agents.project_understanding.agent import (
    InvalidSessionStateError,
    SessionNotFoundError,
)
from app.api.v1.health import router as health_router
from app.api.v1.understanding import router as understanding_router
from app.core.config import get_settings
from app.core.logging import setup_logging
from app.llm.base import LLMConfigurationError, LLMGenerationError


def create_app() -> FastAPI:
    """Create and configure the FastAPI application instance."""
    settings = get_settings()
    setup_logging(settings.log_level)

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description="Modular AI agent service for VerifiedLog (starting with Project Understanding Agent).",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(SessionNotFoundError)
    async def session_not_found_handler(_: Request, exc: SessionNotFoundError) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_404_NOT_FOUND,
            content={"detail": str(exc)},
        )

    @app.exception_handler(InvalidSessionStateError)
    async def invalid_state_handler(_: Request, exc: InvalidSessionStateError) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content={"detail": str(exc)},
        )

    @app.exception_handler(LLMConfigurationError)
    async def llm_config_error_handler(_: Request, exc: LLMConfigurationError) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={"detail": str(exc)},
        )

    @app.exception_handler(LLMGenerationError)
    async def llm_generation_error_handler(_: Request, exc: LLMGenerationError) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_502_BAD_GATEWAY,
            content={"detail": str(exc)},
        )

    app.include_router(health_router, prefix="/api/v1")
    app.include_router(understanding_router, prefix="/api/v1")
    return app


app = create_app()
