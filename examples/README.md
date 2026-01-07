# Examples

Demo projects showing local-promptops workflow with multiple prompt versions and real LLM integration.

## Prerequisites

### LLM Authentication

The CLI uses Google Vertex AI / Gemini for LLM operations:

```bash
# Option 1: Vertex AI (GCP) - recommended
gcloud auth application-default login

# Option 2: Gemini API key
export GEMINI_API_KEY=your-api-key

# Option 3: Other providers (for direct API demos)
export OPENAI_API_KEY=sk-...
export ANTHROPIC_API_KEY=sk-ant-...
```

### Install Dependencies

```bash
# Python CLI (required)
cd ../packages/cli
python3 -m venv .venv
source .venv/bin/activate
pip install -e .

# Python demo
cd ../examples/py-demo
pip install -e .
```

## Quick Start

```bash
# Test LLM integration
promptops llm test "Hello, world!"

# Python Demo (with real LLM calls via Gemini)
cd py-demo
python scripts/setup.py
python -m src.demo      # Run greeting demo with Gemini
```

## What's Included

### Prompt Versions (`prompts/`)

Each prompt has its own version history (per-prompt versioning):

```
prompts/
├── greeting/               # Greeting prompt versions (Markdown format)
│   ├── v1.prompt.md        # Basic functionality
│   ├── v2.prompt.md        # Added conditionals
│   └── v3.prompt.md        # Full-featured with loops
├── assistant/              # Assistant prompt versions
│   ├── v1.prompt.md
│   ├── v2.prompt.md
│   └── v3.prompt.md
├── summarizer/             # Summarizer prompt versions
│   ├── v1.prompt.md
│   ├── v2.prompt.md
│   └── v3.prompt.md
├── summary/
│   └── v1.yaml             # YAML format (multiple prompts per file)
└── qa/
    └── v1.yaml             # Q&A prompts in YAML format
```

**Supported formats**:
- `.prompt.md` - Single prompt with YAML frontmatter
- `.yaml` - Multiple prompts per file

**Note**: Versions are scoped per-prompt, not global. Each prompt maintains its own independent v1, v2, v3... sequence.

### Python Demo (`py-demo/`)

```bash
# Setup
python scripts/setup.py              # Initialize database
python -m src.demo                   # Basic greeting demo (uses Gemini)
PROMPT_LABEL=staging python -m src.demo  # Test staging label
python -m src.chat                   # Chat assistant demo
python -m src.summarize              # Summarizer demo
python -m src.compare_versions       # Compare versions
python -m src.view_stats             # View statistics

# Run evals with LLM
promptops eval run examples/evals/greeting-quality.eval.yaml

# Run evals without LLM (sync mode)
promptops eval run examples/evals/greeting-quality.eval.yaml --sync

# Export runs to JSONL
python -m src.export_runs

# NEW: Vertex AI native evaluation
python scripts/run_vertexai_eval.py

# NEW: Prompt workflow demo (import, add, label, diff)
python scripts/prompt_workflow.py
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
   python -m src.demo
   ```

2. **Test staging** (new v3)
   ```bash
   PROMPT_LABEL=staging python -m src.demo
   ```

3. **Compare outputs**
   ```bash
   python -m src.compare_versions
   ```

4. **View metrics**
   ```bash
   python -m src.view_stats
   ```

5. **Promote to production** (via CLI)
   ```bash
   promptops label set greeting production 3 --force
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

### Create Dataset from Runs

Convert imported runs into evaluation datasets via VS Code extension or programmatically.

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

Evaluate prompts with LLM-as-judge scoring using Google Gemini.

### With LLM Execution

Run evaluations against Gemini to test prompt quality:

```bash
# Authenticate (choose one)
gcloud auth application-default login
# or
export GEMINI_API_KEY=your-api-key

# Run evaluation with default model (gemini-2.5-flash)
promptops eval run examples/evals/greeting-quality.eval.yaml

# Run evaluation with specific model
promptops eval run examples/evals/summarizer-eval.eval.yaml --model gemini-2.5-pro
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
| `evals/vertexai-quality.eval.yaml` | **Vertex AI native eval** (uses `label: eval`) |

### Example Datasets

| File | Description |
|------|-------------|
| `datasets/greeting-inputs.jsonl` | Test inputs for greeting prompt |
| `datasets/summarizer-inputs.jsonl` | Test inputs for summarizer prompt |
| `datasets/eval-responses.jsonl` | Pre-generated responses for Vertex AI eval |

### Vertex AI Native Evaluation

Use `label: eval` to run Vertex AI's built-in evaluation metrics on pre-generated responses:

```bash
# Run Vertex AI native evaluation
promptops eval run evals/vertexai-quality.eval.yaml
```

See `evals/vertexai-quality.eval.yaml` for configuration. Dataset must have `prompt` and `response` columns.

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
└── py-demo/                # Python demo
    ├── pyproject.toml
    ├── scripts/setup.py
    ├── src/
    │   ├── demo.py            # Greeting demo with Gemini
    │   ├── chat.py            # Chat demo
    │   ├── summarize.py       # Summarizer demo
    │   ├── compare_versions.py
    │   ├── view_stats.py
    │   └── export_runs.py     # Export runs to JSONL
    └── README.md
```
