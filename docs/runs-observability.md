# Runs and Observability

Runs are the observability layer. They capture real application calls (or eval runs) with inputs, outputs, latency, tokens, and metadata. Runs are stored in the `runs` table and can be imported from JSONL.

## Runs vs Eval Runs

- **Runs (`runs` table):** application observability logs (SDKs, JSONL import)
- **Eval runs (`eval_runs` + `eval_item_results`):** evaluation results created by the CLI runner

## Run Record Format (JSONL)

Run ingestion uses the `RunRecord` schema (`packages/core/src/db/types.ts`).

**Required fields:**
- `prompt.name` (string)
- `input` (object)
- `started_at` (ISO string)

**Optional fields:**
- `id` (string) - if omitted, a deterministic ID is generated
- `kind` (`app`, `eval`, `notebook`)
- `prompt.ref` (label, version number, or version ID; default: `production`)
- `output` (any JSON-serializable value)
- `finished_at` (ISO string)
- `latency_ms` (number)
- `tokens_in`, `tokens_out` (number)
- `cost_usd` (number)
- `status` (`ok` or `error`)
- `error` (string)
- `metadata` (object)

Example JSONL:

```jsonl
{"prompt": {"name": "greeting", "ref": "production"}, "input": {"name": "Alice"}, "output": "Hello Alice", "started_at": "2024-01-15T10:30:00.000Z"}
{"id": "abc123def456", "kind": "app", "prompt": {"name": "assistant", "ref": 2}, "input": {"question": "2+2"}, "output": "4", "started_at": "2024-01-15T10:31:00.000Z", "latency_ms": 120}
```

## Import Workflow

The import flow is shared by the CLI and extension:

```
JSONL -> parseRunsJsonl() -> resolveRunRecords() -> importRuns()
```

Key behaviors:

- Missing `id` values are replaced with a deterministic ID derived from prompt, input, and time.
- The importer resolves prompt refs up front to avoid label drift during long imports.
- Duplicate IDs are flagged as warnings in preview and skipped on import.

## CLI Commands

```bash
# Preview parsed and resolved runs
promptops runs preview runs.jsonl

# Import runs (non-interactive)
promptops runs import runs.jsonl

# Select specific lines
promptops runs import runs.jsonl --select 1,3,5-10
```

## VS Code Extension: Run Import View

The extension provides a **Run Import** view:

1. `PromptOps: Import Runs from File` loads a JSONL file.
2. The view groups rows into **Ready**, **Warnings**, and **Parse Errors**.
3. Select runs to import or create a dataset directly from selected runs.

The "Create Dataset" action converts runs into dataset rows:

- `input` -> dataset `input`
- `output` -> dataset `expected`
- `metadata` -> dataset `metadata.source_*`

## Artifacts and Media Paths

Runs can include multimedia outputs via `output` objects (e.g., from eval artifact generation). If you want to turn these into datasets:

- `RunQueries.runsToDatasetRows()` can copy artifact files into a dataset asset folder
- The dataset rows will then reference those new paths in `expected.artifacts`

Media helpers live in:
- `packages/core/src/utils/media.ts`

## Storage

Runs are stored in the `runs` table:

- `prompt_name` and `prompt_version_id` snapshot the resolved prompt
- `input_json` and `output_json` store payloads
- `metadata_json` stores arbitrary metadata

See `docs/database-schema.md` for full details.
