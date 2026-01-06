"""Tests for the PromptManager."""

import json
import os
import sqlite3
import tempfile
from pathlib import Path

import pytest

from local_promptops import PromptManager, RunParams


@pytest.fixture
def db_path() -> str:
    """Create a temporary database for testing."""
    with tempfile.NamedTemporaryFile(suffix=".db", delete=False) as f:
        db_path = f.name

    # Initialize the database with schema
    conn = sqlite3.connect(db_path)
    conn.executescript(
        """
        -- Prompts table
        CREATE TABLE prompts (
            id TEXT PRIMARY KEY,
            name TEXT UNIQUE NOT NULL,
            type TEXT NOT NULL CHECK (type IN ('text', 'chat')),
            description TEXT,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        -- Prompt versions table
        CREATE TABLE prompt_versions (
            id TEXT PRIMARY KEY,
            prompt_id TEXT NOT NULL REFERENCES prompts(id) ON DELETE CASCADE,
            version_int INTEGER NOT NULL,
            content TEXT NOT NULL,
            config_json TEXT,
            format TEXT CHECK (format IN ('md', 'json')),
            content_hash TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            created_by TEXT,
            UNIQUE (prompt_id, version_int)
        );

        -- Prompt labels table
        CREATE TABLE prompt_labels (
            prompt_id TEXT NOT NULL REFERENCES prompts(id) ON DELETE CASCADE,
            label TEXT NOT NULL,
            prompt_version_id TEXT NOT NULL REFERENCES prompt_versions(id),
            updated_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_by TEXT,
            PRIMARY KEY (prompt_id, label)
        );

        -- Runs table
        CREATE TABLE runs (
            id TEXT PRIMARY KEY,
            kind TEXT NOT NULL CHECK (kind IN ('app', 'eval', 'notebook')),
            prompt_name TEXT NOT NULL,
            prompt_version_id TEXT NOT NULL REFERENCES prompt_versions(id),
            label_used TEXT,
            input_json TEXT NOT NULL,
            output_json TEXT,
            started_at TEXT NOT NULL DEFAULT (datetime('now')),
            finished_at TEXT,
            latency_ms INTEGER,
            tokens_in INTEGER,
            tokens_out INTEGER,
            cost_usd REAL,
            status TEXT NOT NULL CHECK (status IN ('ok', 'error')) DEFAULT 'ok',
            error_text TEXT,
            metadata_json TEXT
        );

        -- Insert test data
        INSERT INTO prompts (id, name, type, description)
        VALUES ('p1', 'greeting', 'text', 'A greeting prompt');

        INSERT INTO prompt_versions (id, prompt_id, version_int, content, content_hash)
        VALUES ('v1', 'p1', 1, 'Hello {{name}}!', 'hash1');

        INSERT INTO prompt_versions (id, prompt_id, version_int, content, content_hash)
        VALUES ('v2', 'p1', 2, 'Hello {{name}}, welcome to {{place}}!', 'hash2');

        INSERT INTO prompt_labels (prompt_id, label, prompt_version_id)
        VALUES ('p1', 'production', 'v1');

        INSERT INTO prompt_labels (prompt_id, label, prompt_version_id)
        VALUES ('p1', 'staging', 'v2');

        -- Chat prompt
        INSERT INTO prompts (id, name, type)
        VALUES ('p2', 'assistant', 'chat');

        INSERT INTO prompt_versions (id, prompt_id, version_int, content, content_hash)
        VALUES ('v3', 'p2', 1, '[{"role": "system", "content": "You are {{persona}}."}]', 'hash3');

        INSERT INTO prompt_labels (prompt_id, label, prompt_version_id)
        VALUES ('p2', 'production', 'v3');
        """
    )
    conn.close()

    yield db_path

    # Cleanup
    os.unlink(db_path)


class TestPromptManager:
    """Tests for PromptManager."""

    def test_get_prompt_by_production_label(self, db_path: str) -> None:
        with PromptManager(db_path) as manager:
            prompt = manager.get_prompt("greeting")
            assert prompt.name == "greeting"
            assert prompt.version_id == "v1"
            assert prompt.version_int == 1
            assert prompt.type == "text"
            assert prompt.content == "Hello {{name}}!"

    def test_get_prompt_by_label(self, db_path: str) -> None:
        with PromptManager(db_path) as manager:
            prompt = manager.get_prompt("greeting", label="staging")
            assert prompt.version_id == "v2"
            assert prompt.version_int == 2

    def test_get_prompt_by_version(self, db_path: str) -> None:
        with PromptManager(db_path) as manager:
            prompt = manager.get_prompt("greeting", version=2)
            assert prompt.version_id == "v2"
            assert prompt.version_int == 2

    def test_get_prompt_not_found(self, db_path: str) -> None:
        with PromptManager(db_path) as manager:
            with pytest.raises(ValueError, match='Prompt "nonexistent"'):
                manager.get_prompt("nonexistent")

    def test_get_prompt_version_not_found(self, db_path: str) -> None:
        with PromptManager(db_path) as manager:
            with pytest.raises(ValueError, match="version 99 not found"):
                manager.get_prompt("greeting", version=99)

    def test_compile_text_prompt(self, db_path: str) -> None:
        with PromptManager(db_path) as manager:
            prompt = manager.get_prompt("greeting")
            result = manager.compile(prompt, {"name": "Alice"})
            assert result == "Hello Alice!"

    def test_compile_text_prompt_multiple_vars(self, db_path: str) -> None:
        with PromptManager(db_path) as manager:
            prompt = manager.get_prompt("greeting", label="staging")
            result = manager.compile(prompt, {"name": "Bob", "place": "Paris"})
            assert result == "Hello Bob, welcome to Paris!"

    def test_compile_chat_prompt(self, db_path: str) -> None:
        with PromptManager(db_path) as manager:
            prompt = manager.get_prompt("assistant")
            result = manager.compile(prompt, {"persona": "helpful assistant"})
            assert isinstance(result, list)
            assert len(result) == 1
            assert result[0]["role"] == "system"
            assert result[0]["content"] == "You are helpful assistant."

    def test_list_prompts(self, db_path: str) -> None:
        with PromptManager(db_path) as manager:
            prompts = manager.list_prompts()
            assert len(prompts) == 2
            names = [p.name for p in prompts]
            assert "greeting" in names
            assert "assistant" in names


class TestRunLogging:
    """Tests for run logging."""

    def test_log_run(self, db_path: str) -> None:
        with PromptManager(db_path) as manager:
            prompt = manager.get_prompt("greeting")

            run_id = manager.log_run(
                RunParams(
                    prompt_version_id=prompt.version_id,
                    input={"name": "Alice"},
                    output="Hello Alice!",
                    label_used="production",
                )
            )

            assert run_id is not None
            assert len(run_id) == 16

    def test_log_run_with_metrics(self, db_path: str) -> None:
        with PromptManager(db_path) as manager:
            prompt = manager.get_prompt("greeting")

            run_id = manager.log_run(
                RunParams(
                    prompt_version_id=prompt.version_id,
                    input={"name": "Bob"},
                    output="Hello Bob!",
                    latency_ms=150,
                    tokens_in=10,
                    tokens_out=5,
                    cost_usd=0.001,
                    metadata={"model": "gpt-4"},
                )
            )

            run = manager.get_run(run_id)
            assert run is not None
            assert run.latency_ms == 150
            assert run.tokens_in == 10
            assert run.tokens_out == 5
            assert run.cost_usd == 0.001
            assert run.metadata == {"model": "gpt-4"}

    def test_log_run_with_error(self, db_path: str) -> None:
        with PromptManager(db_path) as manager:
            prompt = manager.get_prompt("greeting")

            run_id = manager.log_run(
                RunParams(
                    prompt_version_id=prompt.version_id,
                    input={"name": "Charlie"},
                    status="error",
                    error_text="API timeout",
                )
            )

            run = manager.get_run(run_id)
            assert run is not None
            assert run.status == "error"
            assert run.error_text == "API timeout"

    def test_get_run_not_found(self, db_path: str) -> None:
        with PromptManager(db_path) as manager:
            run = manager.get_run("nonexistent")
            assert run is None


class TestContextManager:
    """Tests for context manager usage."""

    def test_with_statement(self, db_path: str) -> None:
        with PromptManager(db_path) as manager:
            prompt = manager.get_prompt("greeting")
            assert prompt.name == "greeting"

    def test_close(self, db_path: str) -> None:
        manager = PromptManager(db_path)
        prompt = manager.get_prompt("greeting")
        assert prompt.name == "greeting"
        manager.close()
