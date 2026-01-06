# Architecture Overview

This document describes the system architecture of Local PromptOps.

## High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                         Applications                                 │
│  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐      │
│  │   Node.js App   │  │   Python App    │  │  Jupyter/Colab  │      │
│  │   (TypeScript)  │  │                 │  │                 │      │
│  └────────┬────────┘  └────────┬────────┘  └────────┬────────┘      │
│           │                    │                    │                │
│           ▼                    ▼                    ▼                │
│  ┌─────────────────────────────────────────────────────────────┐    │
│  │                        SDK Layer                             │    │
│  │  ┌───────────────────┐    ┌───────────────────┐             │    │
│  │  │  @local-promptops │    │   local-promptops │             │    │
│  │  │       /sdk        │    │      (Python)     │             │    │
│  │  │                   │    │                   │             │    │
│  │  │  • getPrompt()    │    │  • get_prompt()   │             │    │
│  │  │  • compile()      │    │  • compile()      │             │    │
│  │  │  • logRun()       │    │  • log_run()      │             │    │
│  │  └───────────────────┘    └───────────────────┘             │    │
│  └──────────────────────────────┬──────────────────────────────┘    │
│                                 │                                    │
└─────────────────────────────────┼────────────────────────────────────┘
                                  │
                                  ▼
┌─────────────────────────────────────────────────────────────────────┐
│                         SQLite Database                              │
│                      .promptops/prompts.db                           │
│                                                                      │
│  ┌──────────┐ ┌────────────────┐ ┌───────────────┐ ┌─────────┐     │
│  │ prompts  │ │ prompt_versions│ │ prompt_labels │ │  runs   │     │
│  └──────────┘ └────────────────┘ └───────────────┘ └─────────┘     │
│  ┌──────────┐ ┌────────────────┐ ┌───────────────────────────┐     │
│  │ datasets │ │   eval_specs   │ │ eval_runs / eval_results  │     │
│  └──────────┘ └────────────────┘ └───────────────────────────┘     │
│                                                                      │
└─────────────────────────────────┬────────────────────────────────────┘
                                  │
                                  ▼
┌─────────────────────────────────────────────────────────────────────┐
│                        Management Layer                              │
│  ┌─────────────────────────────┐  ┌─────────────────────────────┐   │
│  │      CLI                    │  │      VS Code Extension      │   │
│  │  @local-promptops/cli       │  │      promptops-vscode       │   │
│  │                             │  │                             │   │
│  │  • promptops init           │  │  • Prompts Explorer         │   │
│  │  • promptops prompt import  │  │  • Version Comparison       │   │
│  │  • promptops label set      │  │  • Inline Editing           │   │
│  │  • promptops eval run       │  │  • Dataset/Eval views        │   │
│  └─────────────────────────────┘  └─────────────────────────────┘   │
│                                                                      │
└──────────────────────────────────────────────────────────────────────┘
```

## Package Structure

```
local_langfuse/
├── packages/
│   ├── core/           # @local-promptops/core
│   │   └── src/
│   │       ├── db/         # Database connection + query layer
│   │       ├── prompt/     # Parser & compiler
│   │       ├── eval/       # Evaluation framework
│   │       ├── llm/        # Provider adapters + registry
│   │       ├── jsonl/      # Dataset JSONL parsing + types
│   │       ├── ingestion/  # Run JSONL ingestion
│   │       └── utils/      # Media helpers
│   │
│   ├── cli/            # @local-promptops/cli
│   │   └── src/
│   │       └── commands/   # CLI command handlers
│   │
│   └── extension/      # promptops-vscode
│       └── src/
│           ├── views/      # Tree data providers
│           ├── editor/     # CodeLens, decorations, playground
│           ├── filesystem/ # Virtual file system
│           ├── services/   # DB, stats, dataset discovery
│           └── webviews/   # React panels
│
├── sdk-ts/             # @local-promptops/sdk
│   └── src/
│       └── manager.ts      # PromptManager class
│
├── sdk-python/         # local-promptops
│   └── src/
│       └── local_promptops/
│           └── manager.py  # PromptManager class
│
├── examples/           # Demo projects and sample assets
│
└── migrations/
    └── 001_init.sql    # Database schema
```

## Component Details

### Core Package (`@local-promptops/core`)

The foundation library shared by CLI and extension.

```
core/
├── src/
│   ├── db/
│   │   ├── connection.ts   # Database connection & migrations
│   │   └── queries/
│   │       ├── prompts.ts  # Prompt CRUD operations
│   │       ├── datasets.ts # Dataset operations
│   │       ├── evals.ts    # Evaluation operations
│   │       └── runs.ts     # Run ingestion + observability
│   │
│   ├── prompt/
│   │   ├── parser.ts       # YAML frontmatter parsing
│   │   ├── compiler.ts     # Template compilation
│   │   └── types.ts        # Type definitions
│   │
│   └── eval/
│       ├── parser.ts       # Eval spec parsing
│       ├── scorers.ts      # Built-in scorers
│       └── types.ts        # Scorer types
│
│   ├── llm/                # Provider implementations
│   ├── jsonl/              # Dataset JSONL parsing + DatasetRow
│   ├── ingestion/          # Run JSONL parsing + validation
│   └── utils/              # Media helpers for artifacts
│
└── dist/                   # Compiled output
```

**Key Responsibilities:**
- Database connection management with WAL mode
- Schema migrations
- Prompt CRUD with content-hash deduplication
- Template parsing and compilation
- Evaluation framework
- Dataset JSONL parsing and validation (including multimedia rows)
- Run ingestion and runs-to-dataset conversion
- LLM provider abstraction

### LLM Module (`packages/core/src/llm/`)

Provider abstraction for LLM calls in evaluations.

```
llm/
├── types.ts        # LLMProvider interface, request/response types, LLMError
├── providers.ts    # OpenAI, Anthropic, Google, Mock provider implementations
├── registry.ts     # Provider factory and model-to-provider inference
└── index.ts        # Public exports
```

**Key Features:**
- **Provider Abstraction**: Unified interface for OpenAI, Anthropic, Google, and Mock providers
- **Native Fetch**: No SDK dependencies - uses Node 18+ fetch
- **Model Inference**: Automatically infers provider from model name (`gpt-*`/`dall-e` → OpenAI, `claude-*` → Anthropic, `gemini-*` → Google)
- **Error Handling**: Typed errors with retry information for transient failures
- **Mock Provider**: For testing without real API calls

**Usage in Evaluations:**
```typescript
import { createProvider, inferProviderFromModel } from '@local-promptops/core';

const provider = createProvider({ provider: 'openai' });
const response = await provider.chat({
  model: 'gpt-4',
  messages: [{ role: 'user', content: 'Hello' }],
});
```

### JSONL + Ingestion Modules (`packages/core/src/jsonl/`, `packages/core/src/ingestion/`)

Shared parsing and validation logic for datasets and run ingestion.

```
jsonl/
└── index.ts        # DatasetRow type, parsing, validation, serialization

ingestion/
└── jsonl.ts        # Run JSONL parsing + validation (RunRecord)
```

**Key Responsibilities:**
- Canonical dataset row schema (supports audio/images references)
- Error-tolerant JSONL parsing with strict mode for CLI evals
- Run JSONL parsing and summaries for import workflows

### CLI Package (`@local-promptops/cli`)

Command-line interface for prompt management.

```
cli/
├── src/
│   ├── index.ts            # Entry point & Commander setup
│   ├── types.ts            # Option type definitions
│   └── commands/
│       ├── init.ts         # Database initialization
│       ├── prompt.ts       # Prompt list/import/export
│       ├── label.ts        # Label management
│       ├── dataset.ts      # Dataset import/list
│       ├── eval.ts         # Evaluation commands
│       ├── runs.ts         # Run JSONL preview/import
│       ├── artifacts.ts    # Artifact list/prune
│       ├── multimedia-runners.ts # Realtime audio + image runners
│       └── db.ts           # Database utilities
│
└── dist/
    └── index.js            # Compiled entry (bin target)
```

**Key Responsibilities:**
- Initialize and manage database
- Import prompts from Markdown files
- Manage labels (set, remove)
- Import datasets and list datasets
- Run evaluations (sync, async, realtime audio, image generation)
- Preview/import runs from JSONL
- Prune/list eval artifacts
- Database health checks

### VS Code Extension (`promptops-vscode`)

Visual editor integration for prompt management.

```
extension/
├── src/
│   ├── extension.ts        # Activation entry point
│   ├── services/
│   │   ├── database.ts     # Database service
│   │   ├── stats.ts        # Prompt stats + variable analysis
│   │   ├── discovery.ts    # Dataset discovery/auto-import
│   │   └── datasetRowGenerator.ts # LLM-based dataset generation
│   │
│   ├── views/
│   │   ├── prompts.ts      # Prompts tree provider
│   │   ├── datasets.ts     # Datasets tree provider
│   │   ├── evals.ts        # Evaluations tree provider
│   │   ├── runs.ts         # Runs tree provider
│   │   └── runImport.ts    # Run import staging view
│   │
│   ├── editor/
│   │   ├── decorations.ts  # Variable highlighting
│   │   ├── codelens.ts     # Inline actions
│   │   ├── playground.ts   # Custom editor panel
│   │   ├── hovers.ts       # Variable/tooling hovers
│   │   └── gutterDecorations.ts # Gutter markers
│   │
│   └── filesystem/
│       └── provider.ts     # promptdb: virtual FS
│
│   ├── webviews/            # React panels (results, editors, dashboards)
│   └── statusbar/           # Status bar indicator
│
├── syntaxes/
│   └── prompt.tmLanguage.json  # Syntax highlighting
│
└── package.json            # Extension manifest
```

**Key Responsibilities:**
- Tree views for prompts, datasets, evals, runs
- Virtual file system for editing prompts
- Syntax highlighting for .prompt.md files
- CodeLens for inline actions
- Version comparison diffs
- Evaluation runs are executed by invoking the CLI from a terminal
- Run replay and prompt preview commands are placeholders

### TypeScript SDK (`@local-promptops/sdk`)

Read-only SDK for application integration.

```
sdk-ts/
├── src/
│   ├── index.ts            # Public exports
│   ├── manager.ts          # PromptManager class
│   └── types.ts            # Type definitions
│
└── dist/                   # Compiled output
```

**Key Responsibilities:**
- Get prompts by name/label/version
- Compile templates with variables
- Log runs for observability
- Read-only access (no setLabel, no createPrompt)

### Python SDK (`local-promptops`)

Python equivalent of TypeScript SDK.

```
sdk-python/
└── src/
    └── local_promptops/
        ├── __init__.py     # Public exports
        ├── manager.py      # PromptManager class
        ├── compiler.py     # Template compiler
        └── types.py        # Type definitions
```

**Key Responsibilities:**
- Same API surface as TypeScript SDK
- Context manager support
- Strict/non-strict compilation modes

---

## Prompt Types and Runners

Prompt types are defined in `packages/core/src/prompt/types.ts`:

- `text`: Single text template, compiled to a string
- `chat`: JSON array of `{ role, content }`, compiled to messages
- `image`: Image generation prompts (used by image runner)
- `realtime`: Audio/voice prompts (used by realtime runner)

SDKs focus on `text` and `chat`. `image` and `realtime` are primarily used by the CLI evaluation runner and extension UI for multimedia evaluations.

## Data Flow

### Import Flow

```
.prompt.md file
      │
      ▼
┌─────────────────┐
│   CLI Import    │
│                 │
│ 1. Read file    │
│ 2. Parse YAML   │
│ 3. Hash content │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│  Core Library   │
│                 │
│ 1. Check exists │
│ 2. Deduplicate  │
│ 3. Create ver.  │
│ 4. Set labels   │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│    SQLite DB    │
│                 │
│ prompts         │
│ prompt_versions │
│ prompt_labels   │
└─────────────────┘
```

### Runtime Flow

```
Application Code
      │
      │  manager.getPrompt('greeting')
      ▼
┌─────────────────┐
│      SDK        │
│                 │
│ 1. Query by     │
│    name+label   │
│ 2. Return       │
│    PromptRef    │
└────────┬────────┘
         │
         │  manager.compile(prompt, vars)
         ▼
┌─────────────────┐
│    Compiler     │
│                 │
│ 1. Process      │
│    loops        │
│ 2. Process      │
│    conditionals │
│ 3. Substitute   │
│    variables    │
└────────┬────────┘
         │
         │  (LLM call happens in user code)
         │
         │  manager.logRun(params)
         ▼
┌─────────────────┐
│    SQLite DB    │
│                 │
│ runs table      │
└─────────────────┘
```

### Evaluation Flow (Sync, Async, Realtime, Image)

```
Eval spec (YAML)
      │
      ▼
┌─────────────────┐
│  CLI Eval Run   │
│  - Parse spec   │
│  - Load dataset │
│  - Resolve ref  │
└────────┬────────┘
         │
         ▼
┌────────────────────────┐
│ Runner selection       │
│ - sync (compile only)  │
│ - async (LLM call)     │
│ - realtime (audio)     │
│ - image (generation)   │
└────────┬───────────────┘
         │
         ▼
┌─────────────────┐
│ Eval results    │
│ + artifacts     │
└─────────────────┘
```

### Run Ingestion Flow

```
JSONL file
  │
  ▼
parseRunsJsonl()
  │
  ▼
RunQueries.resolveRunRecords()
  │
  ▼
RunQueries.importRuns()
  │
  ▼
runs table
```

---

## Design Decisions

### 1. SQLite as Single Source of Truth

**Decision:** Use SQLite for all data storage.

**Rationale:**
- Zero configuration required
- Works offline
- Atomic transactions
- WAL mode enables concurrent access
- Portable (single file)
- No external dependencies

**Trade-offs:**
- Not suitable for multi-machine deployments
- Limited concurrent write performance

### 2. Immutable Versions

**Decision:** Prompt versions are never modified after creation.

**Rationale:**
- Reproducibility: Same version always returns same content
- Auditability: Full history preserved
- Safety: Can't accidentally break production

**Implementation:**
- Content-hash based deduplication
- Sequential version numbers per prompt
- Labels as movable pointers

### 3. Read-Only SDKs

**Decision:** SDKs cannot modify prompts or labels.

**Rationale:**
- Prevents runtime accidents
- Forces deliberate deployment workflow
- Label changes are auditable (CLI/git)

**Allowed Operations:**
- Read prompts
- Compile templates
- Log runs

**Disallowed Operations:**
- Create prompts
- Set labels
- Delete versions

### 4. Label-Based Deployment

**Decision:** Use movable labels instead of hardcoded versions.

**Rationale:**
- Decouple application code from specific versions
- Enable A/B testing (canary labels)
- Rollback by moving label
- Default to `production` for safety

### 5. Template Syntax

**Decision:** Support a Handlebars-like template syntax (`{{#if}}`, `{{#each}}`).

**Rationale:**
- Familiar syntax for developers
- More expressive than simple substitution
- TypeScript/core is the source of truth (Python supports a subset)

**Supported (TypeScript/core):**
- Variables: `{{name}}`, `{{user.name}}`
- Conditionals: `{{#if}}`, `{{#unless}}`, `{{else}}`
- Loops: `{{#each}}`, `@index`, `@first`, `@last`

### 6. Artifact Storage

**Decision:** Store large multimedia assets (images, audio) on the filesystem, not in the database.

**Rationale:**
- Keeps SQLite database lean and performant.
- Filesystem is better suited for large binary blobs.
- Easier for users to inspect/open artifacts with standard tools.

**Implementation:**
- Location: `.promptops/artifacts/` (gitignored by default).
- Structure: Organized by `runId` and `rowIndex` for traceability.
- References: Database stores relative paths (e.g., `artifacts/evals/...`) in JSON columns.
- Lifecycle: CLI command `promptops artifact prune` manages cleanup.

---

## Extension Points

### Custom Scorers

Custom scorers are parsed but not executed by the core runtime. Implement custom scoring outside the core package if needed.

### Storage Backends (Future)

The architecture supports extending to other backends:

```typescript
interface StorageBackend {
  getPrompt(name: string, label: string): PromptRef;
  logRun(params: RunParams): string;
}

class SQLiteBackend implements StorageBackend { ... }
class RemoteBackend implements StorageBackend { ... }  // Future
```

---

## Security Considerations

### 1. Protected Labels

- `production` label requires `--force` to modify
- Configurable via `settings` table
- Prevents accidental production changes

### 2. SQL Injection

- All queries use parameterized statements
- No string concatenation in SQL

### 3. Local Storage

- Database stored locally (no cloud exposure)
- WAL mode files have same permissions
- User controls access via filesystem

---

## Performance Characteristics

### Database Operations

| Operation | Typical Latency |
|-----------|-----------------|
| Get prompt by label | ~1ms |
| Log run | ~2ms |
| List prompts | ~5ms |
| Import prompt | ~10ms |

### Template Compilation

| Template Size | Typical Latency |
|---------------|-----------------|
| Simple (< 100 chars) | < 0.1ms |
| Medium (< 1KB) | < 1ms |
| Complex (> 10KB) | < 10ms |

### Scaling Limits

| Metric | Comfortable Limit |
|--------|-------------------|
| Prompts | 10,000 |
| Versions per prompt | 1,000 |
| Runs per day | 100,000 |
| Database size | 1 GB |

SQLite handles much larger scales, but these are comfortable operating ranges for this use case.
