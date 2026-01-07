"""PromptManager - the main SDK interface."""

import json
import secrets
import sqlite3
from typing import Any

from .compiler import compile_chat, compile_template
from .types import Message, PromptRef, PromptSummary, Run, RunParams


def _generate_id() -> str:
    return secrets.token_hex(8)


class PromptManager:
    def __init__(self, db_path: str) -> None:
        self._conn = sqlite3.connect(db_path)
        self._conn.row_factory = sqlite3.Row
        self._conn.execute("PRAGMA journal_mode = WAL")
        self._conn.execute("PRAGMA foreign_keys = ON")

    def get_prompt(self, name: str, *, label: str | None = None, version: int | None = None) -> PromptRef:
        cursor = self._conn.cursor()
        if version is not None:
            cursor.execute(
                """
                SELECT pv.id as version_id, pv.version_int, pv.content, pv.config_json, p.name, p.type
                FROM prompt_versions pv JOIN prompts p ON p.id = pv.prompt_id
                WHERE p.name = ? AND pv.version_int = ?
                """,
                (name, version),
            )
            row = cursor.fetchone()
            if not row:
                raise ValueError(f'Prompt "{name}" version {version} not found')
        else:
            label = label or "production"
            cursor.execute(
                """
                SELECT pv.id as version_id, pv.version_int, pv.content, pv.config_json, p.name, p.type
                FROM prompt_labels pl
                JOIN prompt_versions pv ON pv.id = pl.prompt_version_id
                JOIN prompts p ON p.id = pv.prompt_id
                WHERE p.name = ? AND pl.label = ?
                """,
                (name, label),
            )
            row = cursor.fetchone()
            if not row:
                raise ValueError(f'Prompt "{name}" with label "{label}" not found')
        return PromptRef(
            name=row["name"],
            version_id=row["version_id"],
            version_int=row["version_int"],
            type=row["type"],
            content=row["content"],
            config=json.loads(row["config_json"]) if row["config_json"] else {},
        )

    def compile(self, prompt: PromptRef, variables: dict[str, Any], *, strict: bool = True) -> str | list[Message]:
        if prompt.type == "chat":
            messages = json.loads(prompt.content)
            return compile_chat(messages, variables, strict=strict)
        return compile_template(prompt.content, variables, strict=strict)

    def log_run(self, params: RunParams) -> str:
        run_id = _generate_id()
        self._conn.execute(
            """
            INSERT INTO runs (id, kind, prompt_name, prompt_version_id, label_used, input_json, output_json,
                latency_ms, tokens_in, tokens_out, cost_usd, status, error_text, metadata_json)
            VALUES (?, 'app', (SELECT p.name FROM prompts p JOIN prompt_versions pv ON p.id = pv.prompt_id WHERE pv.id = ?),
                ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (run_id, params.prompt_version_id, params.prompt_version_id, params.label_used,
             json.dumps(params.input), json.dumps(params.output) if params.output else None,
             params.latency_ms, params.tokens_in, params.tokens_out, params.cost_usd,
             params.status, params.error_text, json.dumps(params.metadata) if params.metadata else None),
        )
        self._conn.commit()
        return run_id

    def list_prompts(self) -> list[PromptSummary]:
        cursor = self._conn.cursor()
        cursor.execute("SELECT name, type, description, created_at, updated_at FROM prompts ORDER BY name")
        return [PromptSummary(name=r["name"], type=r["type"], description=r["description"],
                             created_at=r["created_at"], updated_at=r["updated_at"]) for r in cursor.fetchall()]

    def close(self) -> None:
        self._conn.close()

    def __enter__(self) -> "PromptManager":
        return self

    def __exit__(self, *args: object) -> None:
        self.close()

