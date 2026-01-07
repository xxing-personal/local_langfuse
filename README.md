# Local PromptOps

**Local-first, SQLite-backed Prompt Management + Evaluation + Observability**

A complete toolkit for managing LLM prompts with version control, A/B testing via labels, evaluation pipelines, and run observability - all stored locally in SQLite.

## Features

- **Prompt Versioning**: Track every change to your prompts with automatic versioning
- **Label-Based Deployment**: Use labels (`production`, `staging`, `eval`) to control which version is served
- **Multi-Format Support**: Import prompts from `.prompt.md` or `.yaml` files
- **Template Compilation**: Mustache-like syntax with variables, conditionals, and loops
- **Evaluation Pipelines**: Define eval specs with custom scorers or Vertex AI native metrics
- **Vertex AI Evaluation**: Built-in support for `text_quality`, `coherence`, `fluency`, `groundedness`
- **Run Observability**: Log every LLM call with latency, tokens, cost, and custom metadata
- **Google Vertex AI Integration**: Built-in LLM support via Google Gemini models
- **Python SDK**: Full-featured SDK for Python applications
- **VS Code Extension**: Visual interface for prompt management
- **CLI**: Full-featured command-line interface (Python-based)

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    VS Code Extension                         │
├─────────────────────────────────────────────────────────────┤
│  Read Operations (fast)     │  LLM Operations (consistent)  │
│  ─────────────────────────  │  ───────────────────────────  │
│  • better-sqlite3 direct    │  • Routes through Python      │
│  • Local TypeScript utils   │  • Google Vertex AI / Gemini  │
└─────────────────┬───────────┴───────────────┬───────────────┘
                  │                           │
                  │                           ▼
                  │               ┌───────────────────────┐
                  │               │  Python Backend       │
                  │               │  (promptops serve)    │
                  │               ├───────────────────────┤
                  │               │  • Google GenAI SDK   │
                  │               │  • Compile + Chat     │
                  │               │  • Eval Runner        │
                  ▼               └───────────────────────┘
        ┌─────────────────┐
        │  SQLite DB      │
        │  .promptops/    │
        └─────────────────┘
```

### Package Structure

```
local-promptops/
├── packages/
│   ├── cli/           # Python CLI + Core library + API server
│   └── extension/     # VS Code extension (TypeScript)
└── sdk-python/        # Standalone Python SDK (lightweight)
```

## Quick Start

### Installation

```bash
# Clone the repository
git clone https://github.com/your-org/local-promptops.git
cd local-promptops

# Install Python CLI
cd packages/cli
python3 -m venv .venv
source .venv/bin/activate
pip install -e .

# Install VS Code extension dependencies (optional)
cd ../extension
pnpm install
```

### Authentication (Google Vertex AI)

The CLI uses Google Vertex AI for LLM operations. Set up authentication:

```bash
# Option 1: Use gcloud CLI (recommended)
gcloud auth application-default login

# Option 2: Set Gemini API key
export GEMINI_API_KEY=your-api-key
```

### Initialize a Project

```bash
promptops init
```

This creates a `.promptops/prompts.db` SQLite database.

### Create a Prompt

#### Option 1: Markdown Format (`.prompt.md`)

Create a file `greeting.prompt.md`:

```markdown
---
name: greeting
type: text
description: A friendly greeting prompt
---
Hello {{name}}!

{{#if location}}
Welcome to {{location}}.
{{/if}}

{{#each interests as |interest|}}
I see you like {{interest}}.
{{/each}}
```

Import it:

```bash
promptops prompt import greeting.prompt.md
```

#### Option 2: YAML Format (`.yaml`)

Create a file `prompts.yaml` with multiple prompts:

```yaml
stock_market_summary:
  system: |
    You are a financial expert. Analyze market data.
  user: |
    Please analyze: {{financial_data}}
  description: Stock analysis prompt

macro_summary:
  system: |
    You are an economist.
  user: |
    Analyze indicators: {{macro_data}}
```

Import specific prompts:

```bash
# List prompts in file
promptops prompt list-file prompts.yaml

# Import a specific prompt
promptops prompt import prompts.yaml --prompt stock_market_summary

# Add with a version message
promptops prompt add --file prompts.yaml --prompt macro_summary --msg "Initial version"
```

### Diff Changes

Compare file changes against the database version:

```bash
# Show diff for a .prompt.md file
promptops prompt diff --file greeting.prompt.md

# Show diff for a specific prompt in YAML file
promptops prompt diff -f prompts.yaml -p stock_market_summary

# Compare against a specific version
promptops prompt diff -f greeting.prompt.md --version 2
```

### Test LLM Integration

```bash
# Test the LLM connection
promptops llm test "What is 2+2?"

# Interactive chat
promptops llm chat

# Check auth status
promptops llm auth
```

### Use in Your Application

```python
from local_promptops import PromptManager, LLMProvider, create_provider

# Prompt management
with PromptManager(".promptops/prompts.db") as manager:
    prompt = manager.get_prompt("greeting")
    result = manager.compile(prompt, {
        "name": "Alice",
        "location": "Paris",
        "interests": ["coding", "AI"],
    })
    print(result)

# Direct LLM usage
provider = create_provider()
response = provider.generate("Explain quantum computing in one sentence")
print(response.text)
```

## Template Syntax

| Feature | Syntax | Example |
|---------|--------|---------|
| Variable | `{{name}}` | `Hello {{name}}!` |
| Nested | `{{user.name}}` | `Hello {{user.name}}!` |
| Conditional | `{{#if cond}}...{{/if}}` | `{{#if premium}}Welcome, VIP!{{/if}}` |
| Else | `{{#if cond}}...{{else}}...{{/if}}` | `{{#if logged_in}}Hi{{else}}Please log in{{/if}}` |
| Unless | `{{#unless cond}}...{{/unless}}` | `{{#unless muted}}🔔{{/unless}}` |
| Loop | `{{#each items}}...{{/each}}` | `{{#each tags}}#{{this}} {{/each}}` |
| Loop Alias | `{{#each items as \|item\|}}` | `{{#each users as \|u\|}}{{u.name}}{{/each}}` |

## Evaluations

### Standard Evaluation (with LLM generation)

Create an eval spec `my-eval.yaml`:

```yaml
name: greeting-eval
description: Test the greeting prompt
prompt: greeting
label: production
dataset: test-greetings
model: gemini-2.5-flash
temperature: 0.1
scorers:
  - type: contains
    value: "Hello"
    threshold: 1.0
  - type: llm_judge
    criteria: "Is the greeting friendly and personalized?"
    threshold: 0.8
```

Run it:

```bash
promptops eval run my-eval.yaml
```

### Vertex AI Native Evaluation

Use `label: eval` to run Vertex AI's built-in evaluation on pre-generated responses:

```yaml
name: quality-eval
prompt: greeting
label: eval  # Special label: skips LLM, runs Vertex AI eval only
dataset: eval-dataset  # Must have 'prompt' and 'response' columns
vertexai_metrics:
  - text_quality
  - coherence
  - fluency
  - groundedness
```

Dataset format for Vertex AI eval:
```jsonl
{"prompt": "What is Python?", "response": "Python is...", "reference": "..."}
```

### Supported Scorers

**Custom scorers** (standard mode):
- **exact_match**: Exact string comparison
- **contains**: Substring matching
- **regex**: Regular expression matching
- **llm_judge**: LLM-based evaluation using Gemini
- **semantic_similarity**: LLM-based semantic comparison

**Vertex AI metrics** (`label: eval` mode):
- **text_quality**: Overall text quality
- **coherence**: Logical coherence
- **fluency**: Language fluency
- **safety**: Content safety
- **groundedness**: Factual grounding
- **exact_match**, **rouge_l_sum**, **bleu**: Standard NLP metrics

## CLI Reference

```bash
# Initialize
promptops init

# Prompts
promptops prompt list                            # List all prompts
promptops prompt import <file>                   # Import from .prompt.md or .yaml
promptops prompt import <file> --prompt <name>   # Import specific prompt from YAML
promptops prompt add -f <file> -m "message"      # Add with version message
promptops prompt add -f <file> -p <name> -l tag  # Add with label
promptops prompt diff -f <file>                  # Diff file vs database
promptops prompt diff -f <file> --version 2     # Diff against specific version
promptops prompt versions <name>                 # List all versions with labels
promptops prompt get <name> <label>              # Get prompt by label
promptops prompt label <name> <label>            # Set label on latest version
promptops prompt list-file <file>                # List prompts in a file
promptops prompt show <name>                     # Show prompt content
promptops prompt show <name> --label production  # Show by label

# Evaluations
promptops eval run <spec.yaml>

# LLM Commands
promptops llm test <prompt>        # Test LLM connection
promptops llm chat                 # Interactive chat
promptops llm models               # List available models
promptops llm auth                 # Check auth status

# API Server (for VS Code extension)
promptops serve [--host HOST] [--port PORT] [--db-path PATH]

# Help
promptops --help
promptops <command> --help
```

## Packages

| Package | Description | Language |
|---------|-------------|----------|
| `packages/cli` | CLI + Core library + API server + LLM provider | Python |
| `packages/extension` | VS Code extension | TypeScript |
| `sdk-python` | Standalone Python SDK (lightweight) | Python |

## Development

### Prerequisites

- Python 3.9+
- Node.js 18+ (for VS Code extension only)
- pnpm 8+ (for VS Code extension only)
- Google Cloud account (for Vertex AI) or Gemini API key

### Setup

```bash
# Python CLI
cd packages/cli
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
pytest

# Python SDK
cd sdk-python
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
pytest

# VS Code extension
cd packages/extension
pnpm install
pnpm build
```

### Project Structure

```
local-promptops/
├── packages/
│   ├── cli/                        # Python CLI + Core
│   │   └── src/local_promptops/
│   │       ├── cli/                # CLI commands (typer)
│   │       │   └── commands/       # init, prompt, eval, serve, llm
│   │       ├── core/               # Core library
│   │       │   ├── compiler.py     # Template compiler
│   │       │   ├── manager.py      # PromptManager
│   │       │   ├── parser.py       # Prompt file parser
│   │       │   └── types.py        # Data types
│   │       ├── db/                 # Database layer
│   │       │   ├── connection.py   # SQLite connection
│   │       │   ├── prompts.py      # Prompt queries
│   │       │   └── schema.py       # Schema & migrations
│   │       ├── eval/               # Evaluation framework
│   │       │   ├── runner.py       # Eval runner
│   │       │   └── scorers.py      # Scoring functions
│   │       ├── llm/                # LLM provider
│   │       │   └── provider.py     # Google Vertex AI / Gemini
│   │       └── server/             # FastAPI server
│   │           └── main.py         # API endpoints
│   └── extension/                  # VS Code extension
│       └── src/
│           ├── views/              # Tree data providers
│           ├── services/           # Database, Python bridge
│           │   └── pythonBridge.ts # Routes LLM calls to Python
│           └── webviews/           # React webviews
└── sdk-python/                     # Standalone SDK
    └── src/local_promptops/
        ├── manager.py              # PromptManager
        ├── compiler.py             # Template compiler
        └── types.py                # Data types
```

## Database Schema

The SQLite database contains:

- **prompts**: Prompt metadata (name, type, description)
- **prompt_versions**: Versioned content with hashes
- **prompt_labels**: Label -> version mappings
- **datasets**: Evaluation datasets
- **eval_specs**: Evaluation configurations
- **eval_runs**: Evaluation execution records
- **eval_item_results**: Per-row evaluation results
- **runs**: Application run logs for observability

## License

MIT

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Run tests: `pytest`
5. Submit a pull request
