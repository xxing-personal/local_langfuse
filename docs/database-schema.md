# Database Schema

Local PromptOps uses SQLite for all data storage. This document describes the complete database schema.

## Overview

The database is stored at `.promptops/prompts.db` by default and uses:
- **WAL mode** for concurrent read/write access
- **Foreign keys** enforced for referential integrity
- **16-character hex IDs** generated via `randomblob(8)`

## Entity Relationship Diagram

```
┌─────────────┐       ┌──────────────────┐       ┌───────────────┐
│   prompts   │──────<│  prompt_versions │>──────│ prompt_labels │
│   (1:N)     │       │                  │       │   (N:1)       │
└─────────────┘       └──────────────────┘       └───────────────┘
                              │
                              │
                              ▼
                        ┌──────────┐
                        │   runs   │
                        └──────────┘

┌──────────────┐       ┌─────────────┐       ┌───────────────────┐
│  eval_specs  │──────<│  eval_runs  │>──────│ eval_item_results │
│              │       │             │       │                   │
└──────────────┘       └─────────────┘       └───────────────────┘
                              │
                              │
                              ▼
                        ┌──────────┐
                        │ datasets │
                        └──────────┘
```

---

## Tables

### prompts

Stores prompt metadata (stable identity).

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | TEXT | PRIMARY KEY | 16-char hex ID |
| `name` | TEXT | UNIQUE NOT NULL | Human-readable name |
| `type` | TEXT | NOT NULL, CHECK | `'text'`, `'chat'`, `'image'`, or `'realtime'` |
| `description` | TEXT | | Optional description |
| `created_at` | TEXT | NOT NULL | ISO timestamp |
| `updated_at` | TEXT | NOT NULL | ISO timestamp |

**SQL:**
```sql
CREATE TABLE prompts (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
    name TEXT UNIQUE NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('text', 'chat', 'image', 'realtime')),
    description TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

---

### prompt_versions

Stores immutable content snapshots.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | TEXT | PRIMARY KEY | 16-char hex ID |
| `prompt_id` | TEXT | FOREIGN KEY | Reference to prompts.id |
| `version_int` | INTEGER | NOT NULL | Sequential version number (1, 2, 3...) |
| `content` | TEXT | NOT NULL | Template content |
| `config_json` | TEXT | | YAML frontmatter as JSON |
| `format` | TEXT | CHECK | `'md'` or `'json'` |
| `content_hash` | TEXT | NOT NULL | SHA-256 hash for deduplication |
| `created_at` | TEXT | NOT NULL | ISO timestamp |
| `created_by` | TEXT | | User/system that created version |

**Constraints:**
- `UNIQUE(prompt_id, version_int)` - Each prompt has unique version numbers
- `FOREIGN KEY (prompt_id) REFERENCES prompts(id) ON DELETE CASCADE`

**Indexes:**
```sql
CREATE INDEX idx_prompt_versions_prompt_version
    ON prompt_versions(prompt_id, version_int DESC);
```

---

### prompt_labels

Stores movable pointers from labels to versions.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `prompt_id` | TEXT | FOREIGN KEY | Reference to prompts.id |
| `label` | TEXT | NOT NULL | Label name (e.g., 'production') |
| `prompt_version_id` | TEXT | FOREIGN KEY | Reference to prompt_versions.id |
| `updated_at` | TEXT | NOT NULL | ISO timestamp |
| `updated_by` | TEXT | | User/system that moved label |

**Constraints:**
- `PRIMARY KEY (prompt_id, label)` - One label per prompt
- `FOREIGN KEY (prompt_id) REFERENCES prompts(id) ON DELETE CASCADE`
- `FOREIGN KEY (prompt_version_id) REFERENCES prompt_versions(id) ON DELETE CASCADE`

**Indexes:**
```sql
CREATE INDEX idx_prompt_labels_prompt_label
    ON prompt_labels(prompt_id, label);
```

---

### datasets

Stores evaluation datasets.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | TEXT | PRIMARY KEY | 16-char hex ID |
| `name` | TEXT | UNIQUE NOT NULL | Dataset name |
| `format` | TEXT | NOT NULL, CHECK | Currently only `'jsonl'` |
| `storage_kind` | TEXT | NOT NULL, CHECK | `'path'` or `'blob'` |
| `path` | TEXT | | File path (if storage_kind = 'path') |
| `blob` | BLOB | | Inline data (if storage_kind = 'blob') |
| `created_at` | TEXT | NOT NULL | ISO timestamp |
| `updated_at` | TEXT | NOT NULL | ISO timestamp |

**SQL:**
```sql
CREATE TABLE datasets (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
    name TEXT UNIQUE NOT NULL,
    format TEXT NOT NULL DEFAULT 'jsonl' CHECK (format IN ('jsonl')),
    storage_kind TEXT NOT NULL CHECK (storage_kind IN ('path', 'blob')),
    path TEXT,
    blob BLOB,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

---

### eval_specs

Stores evaluation specifications.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | TEXT | PRIMARY KEY | 16-char hex ID |
| `name` | TEXT | UNIQUE NOT NULL | Evaluation name |
| `spec_yaml` | TEXT | NOT NULL | Full YAML specification |
| `created_at` | TEXT | NOT NULL | ISO timestamp |
| `updated_at` | TEXT | NOT NULL | ISO timestamp |

---

### eval_runs

Stores evaluation execution records.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | TEXT | PRIMARY KEY | 16-char hex ID |
| `eval_spec_id` | TEXT | FOREIGN KEY | Reference to eval_specs.id |
| `dataset_id` | TEXT | FOREIGN KEY | Reference to datasets.id |
| `prompt_ref_type` | TEXT | NOT NULL, CHECK | `'label'` or `'version'` |
| `prompt_ref_value` | TEXT | NOT NULL | Label name or version number |
| `prompt_name` | TEXT | | Resolved prompt name snapshot |
| `prompt_version_id` | TEXT | | Resolved prompt version ID |
| `model_config_json` | TEXT | | Model configuration override |
| `run_metadata_json` | TEXT | | Run metadata (generator, model, runner type) |
| `status` | TEXT | NOT NULL, CHECK | `'queued'`, `'running'`, `'done'`, `'failed'` |
| `started_at` | TEXT | | Execution start time |
| `finished_at` | TEXT | | Execution end time |
| `summary_json` | TEXT | | Aggregate scores and statistics |
| `created_at` | TEXT | NOT NULL | ISO timestamp |

---

### eval_item_results

Stores per-row evaluation results.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | TEXT | PRIMARY KEY | 16-char hex ID |
| `eval_run_id` | TEXT | FOREIGN KEY | Reference to eval_runs.id |
| `row_index` | INTEGER | NOT NULL | Dataset row index (0-based) |
| `input_json` | TEXT | NOT NULL | Input variables as JSON |
| `output_json` | TEXT | | LLM output as JSON |
| `expected_json` | TEXT | | Expected output as JSON |
| `scores_json` | TEXT | | Scorer results as JSON |
| `error_text` | TEXT | | Error message if failed |
| `usage_json` | TEXT | | Usage stats for LLM calls |

**Constraints:**
- `UNIQUE(eval_run_id, row_index)` - One result per row per run
- `FOREIGN KEY (eval_run_id) REFERENCES eval_runs(id) ON DELETE CASCADE`

**Notes:**
- Async evals store output as `{ "content": "...", "artifacts": { "audio": [...], "images": [...] } }`.
- `usage_json` includes token counts and cost when provided by the LLM provider.

**Indexes:**
```sql
CREATE INDEX idx_eval_item_results_run_row
    ON eval_item_results(eval_run_id, row_index);
```

---

### runs

Stores observability logs for LLM calls.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | TEXT | PRIMARY KEY | 16-char hex ID |
| `kind` | TEXT | NOT NULL, CHECK | `'app'`, `'eval'`, or `'notebook'` |
| `prompt_name` | TEXT | NOT NULL | Prompt name snapshot |
| `prompt_version_id` | TEXT | FOREIGN KEY | Reference to prompt_versions.id |
| `label_used` | TEXT | | Label that was used to fetch prompt |
| `input_json` | TEXT | NOT NULL | Input variables as JSON |
| `output_json` | TEXT | | LLM response as JSON |
| `started_at` | TEXT | NOT NULL | ISO timestamp |
| `finished_at` | TEXT | | ISO timestamp |
| `latency_ms` | INTEGER | | Response time in milliseconds |
| `tokens_in` | INTEGER | | Input token count |
| `tokens_out` | INTEGER | | Output token count |
| `cost_usd` | REAL | | Estimated cost in USD |
| `status` | TEXT | NOT NULL, CHECK | `'ok'` or `'error'` |
| `error_text` | TEXT | | Error message if status = 'error' |
| `metadata_json` | TEXT | | Additional metadata as JSON |

**Indexes:**
```sql
CREATE INDEX idx_runs_prompt_version_started
    ON runs(prompt_version_id, started_at DESC);
```

---

### settings

Stores configuration key-value pairs.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `key` | TEXT | PRIMARY KEY | Setting name |
| `value` | TEXT | NOT NULL | Setting value (often JSON) |

**Default Values:**
```sql
INSERT INTO settings (key, value)
VALUES ('protected_labels', '["production"]');
```

**Additional Keys:**
- `archived_versions` (JSON array of prompt_version IDs, used by the VS Code extension)

---

## Migrations

Migrations are tracked in the `_migrations` table:

| Column | Type | Description |
|--------|------|-------------|
| `name` | TEXT | Migration file name (PRIMARY KEY) |
| `applied_at` | TEXT | ISO timestamp when applied |

Current migrations:
- `001_init.sql` - Initial schema
- `002_eval_metadata.sql` - Eval run prompt snapshot + usage stats
- `003_run_metadata.sql` - Eval run metadata JSON
- `004_prompt_types.sql` - Add `image` and `realtime` prompt types

---

## Common Queries

### Get prompt by name with production label

```sql
SELECT pv.*, p.name, p.type
FROM prompt_versions pv
JOIN prompts p ON p.id = pv.prompt_id
JOIN prompt_labels pl ON pl.prompt_version_id = pv.id
WHERE p.name = 'greeting'
  AND pl.label = 'production';
```

### Get latest version of a prompt

```sql
SELECT pv.*, p.name, p.type
FROM prompt_versions pv
JOIN prompts p ON p.id = pv.prompt_id
WHERE p.name = 'greeting'
ORDER BY pv.version_int DESC
LIMIT 1;
```

### List all prompts with labels

```sql
SELECT
    p.name,
    p.type,
    p.description,
    (SELECT MAX(version_int) FROM prompt_versions WHERE prompt_id = p.id) as latest_version,
    (SELECT GROUP_CONCAT(label, ', ')
     FROM prompt_labels
     WHERE prompt_id = p.id) as labels
FROM prompts p
ORDER BY p.name;
```

### Get runs for a prompt

```sql
SELECT r.*
FROM runs r
JOIN prompt_versions pv ON pv.id = r.prompt_version_id
JOIN prompts p ON p.id = pv.prompt_id
WHERE p.name = 'greeting'
ORDER BY r.started_at DESC
LIMIT 100;
```

### Calculate average latency by prompt

```sql
SELECT
    p.name,
    AVG(r.latency_ms) as avg_latency,
    COUNT(*) as run_count
FROM runs r
JOIN prompt_versions pv ON pv.id = r.prompt_version_id
JOIN prompts p ON p.id = pv.prompt_id
WHERE r.status = 'ok'
GROUP BY p.id
ORDER BY avg_latency DESC;
```

---

## Database Maintenance

### Check integrity

```bash
npx promptops db doctor --check-foreign-keys
```

### Compact database

```bash
npx promptops db doctor --vacuum
```

### Backup

```bash
cp .promptops/prompts.db .promptops/prompts.db.backup
```

### View statistics

```bash
npx promptops db stats
```
