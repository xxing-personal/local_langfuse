"""PromptManager - the main SDK interface."""

import json
import secrets
import sqlite3
from typing import Any, List, Optional, Union

from .compiler import compile_chat, compile_template
from .types import Message, PromptRef, PromptSummary, Run, RunParams


def _generate_id() -> str:
    """Generate a 16-character hex ID."""
    return secrets.token_hex(8)


class PromptManager:
    """
    PromptManager provides the main SDK interface for:
    - Fetching prompts by name, label, or version
    - Compiling prompts with variables
    - Logging runs for observability

    Usage:
        with PromptManager(".promptops/prompts.db") as manager:
            prompt = manager.get_prompt("greeting")
            result = manager.compile(prompt, {"name": "Alice"})
            manager.log_run(RunParams(
                prompt_version_id=prompt.version_id,
                input={"name": "Alice"},
                output=result,
            ))
    """

    def __init__(self, db_path: str) -> None:
        """
        Create a new PromptManager connected to the specified database.

        Args:
            db_path: Path to the SQLite database file
        """
        self._conn = sqlite3.connect(db_path)
        self._conn.row_factory = sqlite3.Row
        self._conn.execute("PRAGMA journal_mode = WAL")
        self._conn.execute("PRAGMA foreign_keys = ON")

    def get_prompt(
        self,
        name: str,
        *,
        label: Optional[str] = None,
        version: Optional[int] = None,
    ) -> PromptRef:
        """
        Get a prompt by name, optionally specifying a label or version.

        - If `version` is specified, fetches that exact version
        - If `label` is specified, fetches the version that label points to
        - If neither is specified, fetches the 'production' label (or raises if not set)

        Args:
            name: The prompt name
            label: The label to fetch (default: 'production')
            version: The specific version to fetch

        Returns:
            The prompt reference with content and metadata

        Raises:
            ValueError: If the prompt is not found
        """
        cursor = self._conn.cursor()

        if version is not None:
            cursor.execute(
                """
                SELECT pv.id as version_id, pv.version_int, pv.content, pv.config_json,
                       p.name, p.type
                FROM prompt_versions pv
                JOIN prompts p ON p.id = pv.prompt_id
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
                SELECT pv.id as version_id, pv.version_int, pv.content, pv.config_json,
                       p.name, p.type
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

    def compile(
        self,
        prompt: PromptRef,
        variables: dict[str, Any],
        *,
        strict: bool = True,
    ) -> Union[str, List[Message]]:
        """
        Compile a prompt with the given variables.

        For text prompts, returns a compiled string.
        For chat prompts, returns a list of compiled messages.

        Args:
            prompt: The prompt reference from get_prompt()
            variables: Variables to substitute
            strict: If True, raise error on missing variables

        Returns:
            Compiled string or message list
        """
        if prompt.type == "chat":
            messages = json.loads(prompt.content)
            return compile_chat(messages, variables, strict=strict)
        return compile_template(prompt.content, variables, strict=strict)

    def log_run(self, params: RunParams) -> str:
        """
        Log a run for observability.

        Args:
            params: Run parameters including prompt version, input, output, and metadata

        Returns:
            The generated run ID
        """
        run_id = _generate_id()

        self._conn.execute(
            """
            INSERT INTO runs (
                id, kind, prompt_name, prompt_version_id, label_used, input_json, output_json,
                latency_ms, tokens_in, tokens_out, cost_usd, status, error_text, metadata_json
            ) VALUES (
                ?, 'app',
                (SELECT p.name FROM prompts p JOIN prompt_versions pv ON p.id = pv.prompt_id WHERE pv.id = ?),
                ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
            )
            """,
            (
                run_id,
                params.prompt_version_id,
                params.prompt_version_id,
                params.label_used,
                json.dumps(params.input),
                json.dumps(params.output) if params.output is not None else None,
                params.latency_ms,
                params.tokens_in,
                params.tokens_out,
                params.cost_usd,
                params.status,
                params.error_text,
                json.dumps(params.metadata) if params.metadata else None,
            ),
        )
        self._conn.commit()

        return run_id

    def get_run(self, run_id: str) -> Optional[Run]:
        """
        Get a run by ID.

        Args:
            run_id: The run ID

        Returns:
            The run record or None if not found
        """
        cursor = self._conn.cursor()
        cursor.execute(
            """
            SELECT id, kind, prompt_version_id, label_used, input_json, output_json,
                   started_at, finished_at, latency_ms, tokens_in, tokens_out,
                   cost_usd, status, error_text, metadata_json
            FROM runs WHERE id = ?
            """,
            (run_id,),
        )
        row = cursor.fetchone()

        if not row:
            return None

        return Run(
            id=row["id"],
            kind=row["kind"],
            prompt_version_id=row["prompt_version_id"],
            label_used=row["label_used"],
            input=json.loads(row["input_json"]),
            output=json.loads(row["output_json"]) if row["output_json"] else None,
            started_at=row["started_at"],
            finished_at=row["finished_at"],
            latency_ms=row["latency_ms"],
            tokens_in=row["tokens_in"],
            tokens_out=row["tokens_out"],
            cost_usd=row["cost_usd"],
            status=row["status"],
            error_text=row["error_text"],
            metadata=json.loads(row["metadata_json"]) if row["metadata_json"] else None,
        )

    def list_prompts(self) -> List[PromptSummary]:
        """
        List all prompts.

        Returns:
            List of prompt summaries
        """
        cursor = self._conn.cursor()
        cursor.execute(
            """
            SELECT name, type, description, created_at, updated_at
            FROM prompts ORDER BY name
            """
        )

        return [
            PromptSummary(
                name=row["name"],
                type=row["type"],
                description=row["description"],
                created_at=row["created_at"],
                updated_at=row["updated_at"],
            )
            for row in cursor.fetchall()
        ]

    def close(self) -> None:
        """
        Close the database connection.
        Call this when done using the manager.
        """
        self._conn.close()

    def __enter__(self) -> "PromptManager":
        """Context manager entry."""
        return self

    def __exit__(self, *args: object) -> None:
        """Context manager exit."""
        self.close()

