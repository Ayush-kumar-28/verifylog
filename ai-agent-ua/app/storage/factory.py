"""Factory for creating the configured SessionRepository."""

from app.core.config import Settings
from app.storage.base import SessionRepository
from app.storage.memory_store import MemorySessionRepository
from app.storage.sqlite_store import SQLiteSessionRepository


def create_session_repository(settings: Settings) -> SessionRepository:
    """Instantiate the configured session store backend."""
    if settings.storage_backend == "memory":
        return MemorySessionRepository()
    return SQLiteSessionRepository(db_path=settings.sqlite_db_path)
