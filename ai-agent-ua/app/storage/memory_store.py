"""In-memory session repository (ideal for tests and ephemeral runs)."""

from typing import TypeVar

from pydantic import BaseModel

from app.storage.base import SessionRepository

T = TypeVar("T", bound=BaseModel)


class MemorySessionRepository(SessionRepository):
    """Thread-safe-enough simple dictionary store for local tests."""

    def __init__(self) -> None:
        self._store: dict[str, tuple[str, str]] = {}

    def get(self, session_id: str, model_cls: type[T]) -> T | None:
        entry = self._store.get(session_id)
        if entry is None:
            return None
        _, payload_json = entry
        return model_cls.model_validate_json(payload_json)

    def save(self, session_id: str, agent_type: str, session: BaseModel) -> None:
        self._store[session_id] = (agent_type, session.model_dump_json())

    def delete(self, session_id: str) -> bool:
        return self._store.pop(session_id, None) is not None
