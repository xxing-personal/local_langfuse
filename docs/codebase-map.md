# Codebase Map

This is a code-level map of the repository so you can locate every subsystem quickly.

## Repository Layout

```
local_langfuse/
├── docs/                     # Product + developer docs (this folder)
├── migrations/               # SQLite schema migrations
├── packages/                 # Monorepo packages
│   ├── core/                 # Core library (DB, prompt, eval, LLM, JSONL)
│   ├── cli/                  # CLI (promptops)
│   └── extension/            # VS Code extension
├── sdk-ts/                   # TypeScript SDK
├── sdk-python/               # Python SDK
├── examples/                 # End-to-end demos + sample datasets/prompts/evals
├── package.json              # Workspace scripts
├── pnpm-workspace.yaml       # pnpm workspace config
├── tsconfig.base.json        # Shared TS config
└── *.md                      # Design notes, plans, and scratch docs
```

### Root Notes and Planning Files

The root contains many one-off design and fix notes (for example `fix-*.md`, `plan*.md`, `*_evals*.md`). Treat them as historical context or working notes, not product docs.

## Packages

### `packages/core/` (Core Library)

Public exports: `packages/core/src/index.ts`

Key modules:

- `packages/core/src/db/` database connection, migrations, and query classes
- `packages/core/src/db/queries/` prompt, dataset, eval, and run queries
- `packages/core/src/prompt/` prompt parsing and template compilation
- `packages/core/src/eval/` eval spec parsing, scorer execution, async scoring
- `packages/core/src/llm/` LLM provider interfaces + OpenAI/Anthropic/Google/Mock
- `packages/core/src/jsonl/` dataset JSONL parser + canonical `DatasetRow`
- `packages/core/src/ingestion/` run JSONL parsing + validation
- `packages/core/src/utils/media.ts` media path safety + artifact naming

Important entry points:

- DB connection + migrations: `packages/core/src/db/connection.ts`
- Prompt compiler: `packages/core/src/prompt/compiler.ts`
- Eval parsing and scoring: `packages/core/src/eval/parser.ts`, `packages/core/src/eval/scorers.ts`
- LLM providers: `packages/core/src/llm/providers.ts`, `packages/core/src/llm/registry.ts`

### `packages/cli/` (CLI)

Entry point: `packages/cli/src/index.ts`

Commands and helpers:

- `packages/cli/src/commands/init.ts` database init
- `packages/cli/src/commands/prompt.ts` prompt list/import/export
- `packages/cli/src/commands/label.ts` label list/set/remove
- `packages/cli/src/commands/dataset.ts` dataset import/list
- `packages/cli/src/commands/eval.ts` eval run/import/list/results
- `packages/cli/src/commands/runs.ts` run JSONL preview/import
- `packages/cli/src/commands/artifacts.ts` artifact list/prune
- `packages/cli/src/commands/multimedia-runners.ts` realtime audio + image runners

### `packages/extension/` (VS Code Extension)

Activation entry: `packages/extension/src/extension.ts`

Subsystems:

- `packages/extension/src/commands/` command handlers
- `packages/extension/src/views/` tree view providers (prompts, datasets, evals, runs, run import)
- `packages/extension/src/filesystem/` `promptdb:` virtual file system
- `packages/extension/src/editor/` decorations, CodeLens, hovers, playground
- `packages/extension/src/shared/` shared UI helpers (models, formatting)
- `packages/extension/src/services/` DB service, stats, dataset discovery, dataset row generation
- `packages/extension/src/statusbar/` status bar indicator
- `packages/extension/src/webviews/` React-based panels (dashboard, eval results, eval comparison, dataset viewer, eval editor, playground)
- `packages/extension/media/` walkthrough content
- `packages/extension/scripts/` webview build tooling

## SDKs

### `sdk-ts/`

- Entry exports: `sdk-ts/src/index.ts`
- Core class: `sdk-ts/src/manager.ts`
- Types: `sdk-ts/src/types.ts`

### `sdk-python/`

- Package: `sdk-python/src/local_promptops/`
- Core class: `sdk-python/src/local_promptops/manager.py`
- Template engine: `sdk-python/src/local_promptops/compiler.py`
- Types: `sdk-python/src/local_promptops/types.py`

## Database Schema

- Migrations: `migrations/*.sql`
- Current schema overview: `docs/database-schema.md`
- Query layer: `packages/core/src/db/queries/*`

## Examples

The `examples/` directory includes:

- `examples/prompts/` versioned prompt files
- `examples/datasets/` JSONL datasets
- `examples/evals/` evaluation specs
- `examples/runs/` run JSONL samples
- `examples/ts-demo/` TypeScript demo app
- `examples/py-demo/` Python demo app
- `examples/multimedia-evals/` realtime + image evaluation samples

## Generated and Local State

- `dist/` folders in packages and SDKs are compiled outputs
- `.promptops/` directories contain local SQLite DBs and artifacts
- `node_modules/` are dependency installs

## Cross-Cutting Workflows (Where to Look)

- Prompt import + versioning: `packages/cli/src/commands/prompt.ts` + `packages/core/src/db/queries/prompts.ts`
- Dataset JSONL parsing: `packages/core/src/jsonl/index.ts`
- Eval runs: `packages/cli/src/commands/eval.ts` + `packages/core/src/eval/*`
- Multimedia eval runners: `packages/cli/src/commands/multimedia-runners.ts`
- Run ingestion: `packages/core/src/ingestion/jsonl.ts` + `packages/core/src/db/queries/runs.ts`
- Run import UI: `packages/extension/src/views/runImport.ts`
- Artifacts: `.promptops/artifacts` + `packages/cli/src/commands/artifacts.ts`
