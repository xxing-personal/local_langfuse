# Examples

Demo projects showing local-promptops workflow with multiple prompt versions and real LLM integration.

## Prerequisites

### LLM API Keys

Set up at least one provider:

```bash
# OpenAI (recommended for demos)
export OPENAI_API_KEY=sk-...

# Anthropic (optional)
export ANTHROPIC_API_KEY=sk-ant-...
```

### Install Dependencies

```bash
# From examples/ directory
cd ts-demo && pnpm install && cd ..
cd py-demo && pip install -e . && cd ..
```

## Quick Start

```bash
# TypeScript Demo (with real LLM calls)
cd ts-demo
npm run setup           # Initialize database
npm run demo            # Run greeting demo with GPT-4o-mini
npm run demo:claude     # Run with Claude 3 Haiku

# Python Demo (with real LLM calls)
cd py-demo
python scripts/setup.py
python -m src.demo      # Run greeting demo with GPT-4o-mini
```

## What's Included

### Prompt Versions (`prompts/`)

Each prompt has its own version history (per-prompt versioning):

```
prompts/
├── greeting/               # Greeting prompt versions
│   ├── v1.prompt.md        # Basic functionality
│   ├── v2.prompt.md        # Added conditionals
│   └── v3.prompt.md        # Full-featured with loops
├── assistant/              # Assistant prompt versions
│   ├── v1.prompt.md
│   ├── v2.prompt.md
│   └── v3.prompt.md
└── summarizer/             # Summarizer prompt versions
    ├── v1.prompt.md
    ├── v2.prompt.md
    └── v3.prompt.md
```

**Note**: Versions are scoped per-prompt, not global. Each prompt maintains its own independent v1, v2, v3... sequence.

### TypeScript Demo (`ts-demo/`)

```bash
# Setup
npm run setup              # Initialize database

# Demos with Real LLM Calls
npm run demo               # Greeting demo (GPT-4o-mini)
npm run demo:staging       # Test staging label
npm run demo:claude        # Use Claude 3 Haiku
npm run chat               # Chat assistant demo
npm run chat:claude        # Chat with Claude
npm run summarize          # Summarizer demo
npm run compare            # Compare versions
npm run stats              # View statistics

# Run Ingestion
npm run export-runs        # Export runs to JSONL with real LLM
npm run import-runs        # Import runs from JSONL
npm run runs-to-dataset    # Convert runs to eval dataset
```

### Python Demo (`py-demo/`)

```bash
# Setup
python scripts/setup.py              # Initialize database
python -m src.demo                   # Basic greeting demo
PROMPT_LABEL=staging python -m src.demo  # Test staging label
python -m src.chat                   # Chat assistant demo
python -m src.summarize              # Summarizer demo
python -m src.compare_versions       # Compare versions
python -m src.view_stats             # View statistics
# Run evals from imported specs
promptops eval run examples/evals/greeting-quality.eval.yaml --sync
# Run Ingestion
python -m src.export_runs                # Export runs to JSONL with real LLM
```

## Prompt Evolution

### greeting

| Version | Template | Features |
|---------|----------|----------|
| v1 | `Hello {{name}}!` | Basic |
| v2 | `+ {{#if company}}...{{/if}}` | Conditionals |
| v3 | `+ {{#each interests}}...{{/each}}` | Loops, emoji |

### assistant (chat)

| Version | System Message | Features |
|---------|---------------|----------|
| v1 | Static message | Basic |
| v2 | `You are {{persona}}...` | Variables |
| v3 | `+ {{#each capabilities}}...` | Loops, constraints |

### summarizer

| Version | Format | Features |
|---------|--------|----------|
| v1 | Basic summary | Simple |
| v2 | `+ length, focus` | Controls |
| v3 | `+ audience, bullets, quotes` | Rich formatting |

## Label Strategy

After setup, labels are configured as:

```
┌─────────────────────────────────────────────────────────┐
│  Prompt      │  production  │  staging  │  latest      │
├─────────────────────────────────────────────────────────┤
│  greeting    │     v2       │    v3     │    v3        │
│  assistant   │     v2       │    v3     │    v3        │
│  summarizer  │     v2       │    v3     │    v3        │
└─────────────────────────────────────────────────────────┘
```

## Workflow Demo

1. **Run production** (stable v2)
   ```bash
   npm run demo  # or python -m src.demo
   ```

2. **Test staging** (new v3)
   ```bash
   npm run demo:staging  # or PROMPT_LABEL=staging python -m src.demo
   ```

3. **Compare outputs**
   ```bash
   npm run compare  # or python -m src.compare_versions
   ```

4. **View metrics**
   ```bash
   npm run stats  # or python -m src.view_stats
   ```

5. **Promote to production**
   ```bash
   # CLI not yet published to npm, use local path:
   node ../packages/cli/dist/index.js label set greeting production 3 --force
   ```

## Run Ingestion System

The Run Ingestion System allows production apps to export LLM runs to JSONL format, then import them into PromptOps for analysis and dataset creation.

### Workflow Overview

```
Production App → JSONL File → PromptOps Database → Eval Datasets
     ↓               ↓              ↓                   ↓
  LLM calls     Export runs    Import runs      runs-to-dataset
```

### JSONL Run Format

Each line in a JSONL file is a complete run record:

```json
{
  "id": "abc123def456",
  "kind": "app",
  "prompt": {"name": "greeting", "ref": "production"},
  "input": {"name": "Alice", "company": "Acme"},
  "output": "Hello Alice from Acme!",
  "started_at": "2024-01-15T10:30:00.000Z",
  "finished_at": "2024-01-15T10:30:01.234Z",
  "latency_ms": 1234,
  "tokens_in": 25,
  "tokens_out": 42,
  "cost_usd": 0.00015,
  "status": "ok",
  "metadata": {"model": "gpt-4o-mini", "environment": "production"}
}
```

### Required Fields

| Field | Type | Description |
|-------|------|-------------|
| `kind` | `"app"` or `"playground"` | Source of the run |
| `prompt` | object | Prompt reference (see below) |
| `input` | object | Variables passed to prompt |
| `started_at` | ISO8601 | When the run started |
| `status` | `"ok"` or `"error"` | Run outcome |

### Prompt Reference Options

The `prompt` field supports three reference types:

```json
// By label (resolved at import time)
{"name": "greeting", "ref": "production"}

// By version number
{"name": "greeting", "ref": 2}

// By version ID (exact match)
{"name": "greeting", "version_id": "abc123..."}
```

### Optional Fields

| Field | Type | Description |
|-------|------|-------------|
| `id` | string | Unique run ID (auto-generated if missing) |
| `output` | string | LLM response |
| `finished_at` | ISO8601 | When run completed |
| `latency_ms` | number | Response time in milliseconds |
| `tokens_in` | number | Input token count |
| `tokens_out` | number | Output token count |
| `cost_usd` | number | Estimated cost |
| `error` | string | Error message if `status: "error"` |
| `metadata` | object | Additional context (model, env, etc.) |

### Export Runs (TypeScript)

```bash
# Export runs with real LLM calls
cd ts-demo
npm run export-runs

# Output: ../runs/exported-runs.jsonl
```

### Export Runs (Python)

```bash
# Export runs with real LLM calls
cd py-demo
python -m src.export_runs

# Output: ../runs/exported-runs-py.jsonl
```

### Import Runs

#### Via CLI

```bash
# Preview runs before importing
promptops runs preview runs/sample-runs.jsonl

# Import runs
promptops runs import runs/sample-runs.jsonl
```

#### Via VS Code Extension

1. Open Runs view in PromptOps sidebar
2. Click the import icon
3. Select your JSONL file
4. Review prompt resolution results
5. Select runs to import
6. Click Import

#### Programmatically (TypeScript)

```typescript
import { RunQueries, parseRunsJsonl, resolvePromptRef } from '@local-promptops/core';

const db = new Database('.promptops/prompts.db');
const runQueries = new RunQueries(db);

// Parse JSONL content
const records = parseRunsJsonl(jsonlContent);

// Resolve prompt references and import
for (const record of records) {
  const resolved = resolvePromptRef(db, record.prompt);
  if (resolved.versionId) {
    runQueries.createRun({
      promptVersionId: resolved.versionId,
      promptName: resolved.promptName,
      input: record.input,
      output: record.output,
      // ... other fields
    });
  }
}
```

### Create Dataset from Runs

Convert imported runs into evaluation datasets:

```bash
# TypeScript
cd ts-demo
npm run runs-to-dataset [prompt-name] [dataset-name] [limit]

# Example
npm run runs-to-dataset greeting greeting-golden 20
```

The transformation:
- `run.input` → `dataset.input`
- `run.output` → `dataset.expected`
- `run.metadata` → `dataset.metadata` (with source tracking)

### Sample JSONL Files

See `runs/sample-runs.jsonl` for example records including:
- Successful runs with full metadata
- Error runs with error messages
- Various prompt reference types
- Production and development environments

## Example Output

### Version Comparison (greeting)

**v1 Output:**
```
Hello Alice!

Welcome to our service.
```

**v2 Output:**
```
Hello Alice!

Great to see someone from TechCorp!

As a Product Manager, I'm sure you'll find our tools helpful.

How can I assist you today?
```

**v3 Output:**
```
Hi Alice! 👋

Wonderful to connect with someone from TechCorp!

I see you're interested in:
• AI Strategy
• User Research
• Data Analytics

I'd love to help you explore these topics!

What brings you here today?
```

## Running Evaluations

Evaluate prompts with LLM-as-judge scoring.

### With LLM Execution

Run evaluations against a real LLM to test prompt quality:

```bash
# Set API key for your provider
export OPENAI_API_KEY=sk-...
# or
export ANTHROPIC_API_KEY=sk-ant-...

# Run evaluation with GPT-4
promptops eval run examples/evals/greeting-quality.eval.yaml --model gpt-4

# Run evaluation with Claude
promptops eval run examples/evals/summarizer-eval.eval.yaml --model claude-3-opus-20240229
```

### Sync Mode (No LLM)

For fast iteration, run without LLM calls (only template-based scoring):

```bash
promptops eval run examples/evals/greeting-quality.eval.yaml --sync
```

### Example Eval Specs

| File | Description |
|------|-------------|
| `evals/greeting-quality.eval.yaml` | LLM-as-judge with rubric for greeting quality |
| `evals/summarizer-eval.eval.yaml` | Multi-scorer eval (regex + multiple llm_judge) |

### Example Datasets

| File | Description |
|------|-------------|
| `datasets/greeting-inputs.jsonl` | Test inputs for greeting prompt |
| `datasets/summarizer-inputs.jsonl` | Test inputs for summarizer prompt |

#### Auto-Discovery (VS Code Extension)

The VS Code extension automatically discovers `.jsonl` dataset files in your workspace:

- **Automatic Import**: Any `.jsonl` file with valid dataset format (rows containing `input` field) is automatically added to the Datasets view
- **Path-based Storage**: Discovered datasets reference the file on disk rather than copying content to the database
- **Change Detection**: File modifications are detected and the dataset timestamp is updated automatically

**Dataset Viewer**: Click on any dataset in the tree view to open the rich webview with:
- Paginated table view
- Search/filter functionality
- Detailed row inspection panel

**Context Menu Actions** (right-click on dataset):
- **Re-sync from Disk**: Manually refresh the dataset timestamp
- **Delete Dataset**: Remove the dataset from the database (does not delete the file)

## Files Overview

```
examples/
├── README.md               # This file
├── prompts/                # Per-prompt version directories
│   ├── greeting/           # greeting v1, v2, v3
│   ├── assistant/          # assistant v1, v2, v3
│   └── summarizer/         # summarizer v1, v2, v3
├── evals/                  # Evaluation specs
│   ├── greeting-quality.eval.yaml
│   └── summarizer-eval.eval.yaml
├── datasets/               # Test datasets
│   ├── greeting-inputs.jsonl
│   └── summarizer-inputs.jsonl
├── runs/                   # Run ingestion examples
│   └── sample-runs.jsonl   # Sample JSONL for import testing
├── ts-demo/                # TypeScript demo
│   ├── package.json
│   ├── scripts/setup.js
│   ├── src/
│   │   ├── demo.ts            # Greeting demo with real LLM
│   │   ├── chat.ts            # Chat demo with real LLM
│   │   ├── summarize.ts       # Summarizer demo
│   │   ├── compare-versions.ts
│   │   ├── view-stats.ts
│   │   ├── export-runs.ts     # Export runs to JSONL
│   │   ├── import-runs.ts     # Import runs from JSONL
│   │   └── runs-to-dataset.ts # Convert runs to dataset
│   └── README.md
└── py-demo/                # Python demo
    ├── pyproject.toml
    ├── scripts/setup.py
    ├── src/
    │   ├── demo.py            # Greeting demo with real LLM
    │   ├── chat.py            # Chat demo
    │   ├── summarize.py       # Summarizer demo
    │   ├── compare_versions.py
    │   ├── view_stats.py
    │   └── export_runs.py     # Export runs to JSONL
    └── README.md
```
