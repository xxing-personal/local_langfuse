"""Prompt database operations."""

import hashlib
import json
import sqlite3
from typing import Dict, Any, List


def create_prompt(conn: sqlite3.Connection, name: str, type: str = "text", description: str = None) -> str:
    conn.execute("INSERT OR IGNORE INTO prompts (name, type, description) VALUES (?, ?, ?)", (name, type, description))
    if description:
        conn.execute("UPDATE prompts SET description = ? WHERE name = ?", (description, name))
    row = conn.execute("SELECT id FROM prompts WHERE name = ?", (name,)).fetchone()
    return row["id"]


def create_prompt_version(
    conn: sqlite3.Connection, prompt_name: str, content: str, type: str = "text",
    description: str = None, config: dict = None
) -> Dict[str, Any]:
    prompt_id = create_prompt(conn, prompt_name, type, description)
    content_hash = hashlib.sha256(content.encode("utf-8")).hexdigest()

    existing = conn.execute(
        "SELECT * FROM prompt_versions WHERE prompt_id = ? AND content_hash = ?", (prompt_id, content_hash)
    ).fetchone()
    if existing:
        return dict(existing)

    last_ver = conn.execute(
        "SELECT MAX(version_int) as max_ver FROM prompt_versions WHERE prompt_id = ?", (prompt_id,)
    ).fetchone()
    next_ver = (last_ver["max_ver"] or 0) + 1

    cursor = conn.execute(
        """
        INSERT INTO prompt_versions (prompt_id, version_int, content, config_json, format, content_hash)
        VALUES (?, ?, ?, ?, 'md', ?) RETURNING *
        """,
        (prompt_id, next_ver, content, json.dumps(config) if config else None, content_hash)
    )
    return dict(cursor.fetchone())


def set_label(conn: sqlite3.Connection, prompt_name: str, label: str, version: int):
    row = conn.execute("SELECT id FROM prompts WHERE name = ?", (prompt_name,)).fetchone()
    if not row:
        raise ValueError(f"Prompt {prompt_name} not found")
    prompt_id = row["id"]

    ver_row = conn.execute(
        "SELECT id FROM prompt_versions WHERE prompt_id = ? AND version_int = ?", (prompt_id, version)
    ).fetchone()
    if not ver_row:
        raise ValueError(f"Version {version} not found for prompt {prompt_name}")
    version_id = ver_row["id"]

    conn.execute(
        """
        INSERT INTO prompt_labels (prompt_id, label, prompt_version_id, updated_at)
        VALUES (?, ?, ?, datetime('now'))
        ON CONFLICT(prompt_id, label) DO UPDATE SET prompt_version_id = excluded.prompt_version_id, updated_at = excluded.updated_at
        """,
        (prompt_id, label, version_id)
    )


def list_prompts(conn: sqlite3.Connection) -> List[Dict[str, Any]]:
    rows = conn.execute("SELECT * FROM prompts ORDER BY name").fetchall()
    return [dict(row) for row in rows]


def get_prompt_by_name(conn: sqlite3.Connection, name: str) -> Dict[str, Any] | None:
    """Get a prompt by name."""
    row = conn.execute("SELECT * FROM prompts WHERE name = ?", (name,)).fetchone()
    return dict(row) if row else None


def get_latest_version(conn: sqlite3.Connection, prompt_name: str) -> Dict[str, Any] | None:
    """Get the latest version of a prompt."""
    row = conn.execute(
        """
        SELECT p.name, p.type, p.description, pv.id, pv.version_int, pv.content, 
               pv.config_json, pv.content_hash, pv.created_at
        FROM prompts p
        JOIN prompt_versions pv ON p.id = pv.prompt_id
        WHERE p.name = ?
        ORDER BY pv.version_int DESC
        LIMIT 1
        """,
        (prompt_name,)
    ).fetchone()
    return dict(row) if row else None


def get_version(conn: sqlite3.Connection, prompt_name: str, version_int: int) -> Dict[str, Any] | None:
    """Get a specific version of a prompt."""
    row = conn.execute(
        """
        SELECT p.name, p.type, p.description, pv.id, pv.version_int, pv.content,
               pv.config_json, pv.content_hash, pv.created_at
        FROM prompts p
        JOIN prompt_versions pv ON p.id = pv.prompt_id
        WHERE p.name = ? AND pv.version_int = ?
        """,
        (prompt_name, version_int)
    ).fetchone()
    return dict(row) if row else None


def list_versions(conn: sqlite3.Connection, prompt_name: str) -> List[Dict[str, Any]]:
    """List all versions of a prompt."""
    rows = conn.execute(
        """
        SELECT pv.id, pv.version_int, pv.content_hash, pv.created_at
        FROM prompts p
        JOIN prompt_versions pv ON p.id = pv.prompt_id
        WHERE p.name = ?
        ORDER BY pv.version_int DESC
        """,
        (prompt_name,)
    ).fetchall()
    return [dict(row) for row in rows]

