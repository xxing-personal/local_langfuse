"""Database schema and initialization."""

import sqlite3
import os

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS prompts (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
    name TEXT UNIQUE NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('text', 'chat', 'image', 'realtime')),
    description TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS prompt_versions (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
    prompt_id TEXT NOT NULL REFERENCES prompts(id) ON DELETE CASCADE,
    version_int INTEGER NOT NULL,
    content TEXT NOT NULL,
    config_json TEXT,
    format TEXT CHECK (format IN ('md', 'json')),
    content_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    created_by TEXT,
    UNIQUE(prompt_id, version_int)
);

CREATE INDEX IF NOT EXISTS idx_prompt_versions_prompt_version ON prompt_versions(prompt_id, version_int DESC);

CREATE TABLE IF NOT EXISTS prompt_labels (
    prompt_id TEXT NOT NULL REFERENCES prompts(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    prompt_version_id TEXT NOT NULL REFERENCES prompt_versions(id) ON DELETE CASCADE,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_by TEXT,
    PRIMARY KEY (prompt_id, label)
);

CREATE INDEX IF NOT EXISTS idx_prompt_labels_prompt_label ON prompt_labels(prompt_id, label);

CREATE TABLE IF NOT EXISTS datasets (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
    name TEXT UNIQUE NOT NULL,
    format TEXT NOT NULL DEFAULT 'jsonl' CHECK (format IN ('jsonl')),
    storage_kind TEXT NOT NULL CHECK (storage_kind IN ('path', 'blob')),
    path TEXT,
    blob BLOB,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS eval_specs (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
    name TEXT UNIQUE NOT NULL,
    spec_yaml TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS eval_runs (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
    eval_spec_id TEXT NOT NULL REFERENCES eval_specs(id) ON DELETE CASCADE,
    dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
    prompt_ref_type TEXT NOT NULL CHECK (prompt_ref_type IN ('label', 'version')),
    prompt_ref_value TEXT NOT NULL,
    model_config_json TEXT,
    status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed')),
    started_at TEXT,
    finished_at TEXT,
    summary_json TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    prompt_name TEXT,
    prompt_version_id TEXT REFERENCES prompt_versions(id),
    run_metadata_json TEXT
);

CREATE TABLE IF NOT EXISTS eval_item_results (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
    eval_run_id TEXT NOT NULL REFERENCES eval_runs(id) ON DELETE CASCADE,
    row_index INTEGER NOT NULL,
    input_json TEXT NOT NULL,
    output_json TEXT,
    expected_json TEXT,
    scores_json TEXT,
    error_text TEXT,
    usage_json TEXT,
    UNIQUE(eval_run_id, row_index)
);

CREATE INDEX IF NOT EXISTS idx_eval_item_results_run_row ON eval_item_results(eval_run_id, row_index);

CREATE TABLE IF NOT EXISTS runs (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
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
    status TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'error')),
    error_text TEXT,
    metadata_json TEXT
);

CREATE INDEX IF NOT EXISTS idx_runs_prompt_version_started ON runs(prompt_version_id, started_at DESC);

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

INSERT OR IGNORE INTO settings (key, value) VALUES ('protected_labels', '["production"]');
"""


def init_db(db_path: str):
    """Initialize the database with the schema."""
    os.makedirs(os.path.dirname(os.path.abspath(db_path)), exist_ok=True)
    conn = sqlite3.connect(db_path)
    try:
        conn.executescript(SCHEMA_SQL)
        conn.commit()
    finally:
        conn.close()

