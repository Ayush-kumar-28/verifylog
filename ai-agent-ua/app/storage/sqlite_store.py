"""SQLite-backed session repository using Python's built-in sqlite3 module."""

import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import TypeVar

from pydantic import BaseModel

from app.storage.base import SessionRepository

T = TypeVar("T", bound=BaseModel)


class SQLiteSessionRepository(SessionRepository):
    """Zero-setup persistent session storage backed by a local SQLite file."""

    def __init__(self, db_path: str = "data/verifiedlog_ai.db") -> None:
        self._db_path = Path(db_path)
        if str(self._db_path) != ":memory:":
            self._db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        return sqlite3.connect(self._db_path)

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS agent_sessions (
                    session_id TEXT PRIMARY KEY,
                    agent_type TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
            conn.commit()

    def get(self, session_id: str, model_cls: type[T]) -> T | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT payload_json FROM agent_sessions WHERE session_id = ?",
                (session_id,),
            ).fetchone()
        if row is None:
            return None
        return model_cls.model_validate_json(row[0])

    def save(self, session_id: str, agent_type: str, session: BaseModel) -> None:
        updated_at = datetime.now(timezone.utc).isoformat()
        payload_json = session.model_dump_json()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO agent_sessions (session_id, agent_type, payload_json, updated_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(session_id) DO UPDATE SET
                    agent_type = excluded.agent_type,
                    payload_json = excluded.payload_json,
                    updated_at = excluded.updated_at
                """,
                (session_id, agent_type, payload_json, updated_at),
            )
            conn.commit()

    def delete(self, session_id: str) -> bool:
        with self._connect() as conn:
            cursor = conn.execute(
                "DELETE FROM agent_sessions WHERE session_id = ?",
                (session_id,),
            )
            conn.commit()
            return cursor.rowcount > 0
