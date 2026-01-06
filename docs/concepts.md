# Core Concepts

Understanding the fundamental concepts behind Local PromptOps.

## The Three-Level Model

Local PromptOps uses a three-level hierarchy:

```
Prompt (stable identity)
  └── Versions (immutable snapshots)
        └── Labels (movable pointers)
```

### Prompts

A prompt is a named entity with a stable identity. It has:

- `name` - Unique identifier (e.g., `greeting`, `summarize`)
- `type` - `text`, `chat`, `image`, or `realtime`
- `description` - Optional human-readable description

Prompts are created automatically when you import a file with a new name.

### Versions

A version is an immutable snapshot of prompt content. Each version has:

- `version_int` - Sequential number (1, 2, 3...)
- `content` - The template body
- `config_json` - YAML frontmatter stored as JSON
- `content_hash` - SHA-256 hash for deduplication

Key properties:

- Versions are immutable and never updated in place.
- Identical content is deduplicated by `content_hash`.
- Each prompt has its own independent version sequence.

### Labels

A label is a movable pointer to a specific version. Common labels:

| Label | Purpose |
|-------|---------|
| `latest` | Auto-updated to newest version on import |
| `production` | Stable version for production use |
| `staging` | Testing before production |
| `canary` | Limited rollout |

Key properties:

- Labels can be moved between versions.
- Some labels are protected and require `--force` to modify.
- Default protected labels in the DB: `production`.

## Datasets

Datasets are collections of inputs and expected outputs for evaluation.

### Storage Kinds

Local PromptOps supports two storage modes for datasets:

1.  **Path Storage** (`storage_kind='path'`):
    - The database stores a reference to a local `.jsonl` file.
    - Content is read from disk on demand.
    - Media paths in the dataset are resolved relative to the JSONL file's directory.
    - **Use case:** Large datasets, Git-versioned datasets, CLI workflows.

2.  **Blob Storage** (`storage_kind='blob'`):
    - The JSONL content is stored directly in the SQLite database as a BLOB.
    - Portable and self-contained within the DB.
    - Media paths are resolved relative to the project root.
    - **Use case:** Small datasets created via the Extension UI, or imported for portability.

### Auto-Discovery

The VS Code extension includes a **Discovery Service** that:
- Watches the workspace for `.jsonl` files.
- Automatically registers them as `path`-based datasets in the database.
- Syncs changes when files are modified (using `mtime` checks).
- Handles naming conflicts by appending counters (e.g., `my-dataset-2`).

## Prompt Files

Prompts are stored in Markdown files with YAML frontmatter.

```markdown
---
name: greeting
type: text
description: A friendly greeting
model:
  provider: openai
  model: gpt-4
  temperature: 0.7
---

Hello {{name}}! Welcome to our service.
```

### Frontmatter Fields

Only `name` and `type` are required and validated. All other fields are optional and stored as-is in `config_json`.

Common optional fields used in this repo:

- `description` (string)
- `model` (object with provider/model/temperature)
- `config` (arbitrary object used by examples)
- `vars` (array of variable definitions)
- `output` (output schema hints)

### Chat Prompts

Chat prompts must be valid JSON arrays of `{ role, content }`:

```markdown
---
name: assistant
type: chat
---
[
  {"role": "system", "content": "You are a helpful assistant."},
  {"role": "user", "content": "{{user_message}}"}
]
```

### Image and Realtime Prompts

`image` and `realtime` prompt types are used by the CLI evaluation runners for multimedia workflows. They are stored like other prompts but typically executed via `promptops eval run` rather than the SDKs.

## The SDK Design

### Read-Only Philosophy

SDKs are intentionally read-only for prompt management:

```typescript
// SDK can do
manager.getPrompt('greeting');
manager.compile(prompt, vars);
manager.logRun(params);

// SDK cannot do
manager.setLabel(...);
manager.createPrompt(...);
```

Label changes are done via CLI or VS Code to keep deployments explicit and auditable.

### Default Label

When calling `getPrompt()` without a label, the SDK defaults to `production`:

```typescript
manager.getPrompt('greeting');
manager.getPrompt('greeting', { label: 'production' });
```

## Workflow Example

```
Developer                           Database
    │                                  │
    │  1. Create greeting.prompt.md    │
    │  2. promptops prompt import ...  │
    │─────────────────────────────────>│
    │                                  │ Creates: greeting v1
    │                                  │ Labels: latest -> v1
    │                                  │
    │  3. Edit prompt                  │
    │  4. promptops prompt import ...  │
    │─────────────────────────────────>│
    │                                  │ Creates: greeting v2
    │                                  │ Labels: latest -> v2
    │                                  │
    │  5. promptops label set ...      │
    │─────────────────────────────────>│
    │                                  │ Labels: production -> v2
```

## Content Deduplication

If you import the same content twice, no new version is created. The CLI reuses the existing version based on `content_hash`.

## Protected Labels

Protected labels require `--force` to modify:

```bash
# This fails
promptops label set greeting production 3

# This works
promptops label set greeting production 3 --force
```

Default protected labels are stored in the `settings` table under `protected_labels`.

## Data Storage

All data is stored locally in SQLite:

```
your-project/
├── .promptops/
│   └── prompts.db      # SQLite database
├── prompts/
│   └── greeting.prompt.md
└── src/
    └── app.ts
```

## Next Steps

- [Template Syntax](./template-syntax.md) - Variables, conditionals, loops
- [CLI Reference](./cli-reference.md) - Full command documentation
- [Database Schema](./database-schema.md) - Table structures
