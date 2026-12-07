"""Abstract repository interface for agent session persistence."""

from abc import ABC, abstractmethod
from typing import TypeVar

from pydantic import BaseModel

T = TypeVar("T", bound=BaseModel)


class SessionRepository(ABC):
    """Persist and retrieve Pydantic session models by session_id."""

    @abstractmethod
    def get(self, session_id: str, model_cls: type[T]) -> T | None:
        """Load a session by ID and deserialize it into model_cls, or return None."""

    @abstractmethod
    def save(self, session_id: str, agent_type: str, session: BaseModel) -> None:
        """Create or update a persisted session record."""

    @abstractmethod
    def delete(self, session_id: str) -> bool:
        """Delete a session by ID. Returns True if a record was removed."""
