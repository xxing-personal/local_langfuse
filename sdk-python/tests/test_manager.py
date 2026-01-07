"""Tests for the PromptManager."""

import sqlite3
import tempfile
from pathlib import Path

import pytest

from local_promptops import PromptManager, RunParams


@pytest.fixture
def db_path():
    """Create a temporary database with test data."""
    with tempfile.TemporaryDirectory() as tmpdir:
        path = Path(tmpdir) / "test.db"
        conn = sqlite3.connect(path)
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS prompts (
                id TEXT PRIMARY KEY,
                name TEXT UNIQUE NOT NULL,
                type TEXT NOT NULL DEFAULT 'text',
                description TEXT,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS prompt_versions (
                id TEXT PRIMARY KEY,
                prompt_id TEXT NOT NULL REFERENCES prompts(id),
                version_int INTEGER NOT NULL,
                content TEXT NOT NULL,
                config_json TEXT,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS prompt_labels (
                prompt_id TEXT NOT NULL REFERENCES prompts(id),
                label TEXT NOT NULL,
                prompt_version_id TEXT NOT NULL REFERENCES prompt_versions(id),
                assigned_at TEXT DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (prompt_id, label)
            );

            CREATE TABLE IF NOT EXISTS runs (
                id TEXT PRIMARY KEY,
                kind TEXT NOT NULL DEFAULT 'app',
                prompt_name TEXT,
                prompt_version_id TEXT,
                label_used TEXT,
                input_json TEXT NOT NULL,
                output_json TEXT,
                started_at TEXT DEFAULT CURRENT_TIMESTAMP,
                finished_at TEXT,
                latency_ms INTEGER,
                tokens_in INTEGER,
                tokens_out INTEGER,
                cost_usd REAL,
                status TEXT DEFAULT 'ok',
                error_text TEXT,
                metadata_json TEXT
            );

            -- Insert test data
            INSERT INTO prompts (id, name, type) VALUES ('p1', 'greeting', 'text');
            INSERT INTO prompt_versions (id, prompt_id, version_int, content)
                VALUES ('v1', 'p1', 1, 'Hello {{name}}!');
            INSERT INTO prompt_versions (id, prompt_id, version_int, content)
                VALUES ('v2', 'p1', 2, 'Hi there, {{name}}!');
            INSERT INTO prompt_labels (prompt_id, label, prompt_version_id)
                VALUES ('p1', 'production', 'v1');
            INSERT INTO prompt_labels (prompt_id, label, prompt_version_id)
                VALUES ('p1', 'staging', 'v2');
            """
        )
        conn.commit()
        conn.close()
        yield str(path)


class TestPromptManager:
    def test_get_prompt_by_label(self, db_path):
        with PromptManager(db_path) as manager:
            prompt = manager.get_prompt("greeting", label="production")
            assert prompt.name == "greeting"
            assert prompt.version_int == 1
            assert prompt.content == "Hello {{name}}!"

    def test_get_prompt_by_version(self, db_path):
        with PromptManager(db_path) as manager:
            prompt = manager.get_prompt("greeting", version=2)
            assert prompt.name == "greeting"
            assert prompt.version_int == 2
            assert prompt.content == "Hi there, {{name}}!"

    def test_get_prompt_default_label(self, db_path):
        with PromptManager(db_path) as manager:
            prompt = manager.get_prompt("greeting")
            assert prompt.version_int == 1  # production label

    def test_get_prompt_not_found(self, db_path):
        with PromptManager(db_path) as manager:
            with pytest.raises(ValueError, match="not found"):
                manager.get_prompt("nonexistent")

    def test_compile_prompt(self, db_path):
        with PromptManager(db_path) as manager:
            prompt = manager.get_prompt("greeting")
            result = manager.compile(prompt, {"name": "Alice"})
            assert result == "Hello Alice!"

    def test_log_run(self, db_path):
        with PromptManager(db_path) as manager:
            prompt = manager.get_prompt("greeting")
            run_id = manager.log_run(
                RunParams(
                    prompt_version_id=prompt.version_id,
                    input={"name": "Alice"},
                    output="Hello Alice!",
                    latency_ms=100,
                )
            )
            assert len(run_id) == 16

            run = manager.get_run(run_id)
            assert run is not None
            assert run.input == {"name": "Alice"}
            assert run.output == "Hello Alice!"
            assert run.latency_ms == 100

    def test_list_prompts(self, db_path):
        with PromptManager(db_path) as manager:
            prompts = manager.list_prompts()
            assert len(prompts) == 1
            assert prompts[0].name == "greeting"

