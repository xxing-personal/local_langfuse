# PromptOps CLI

Python-based CLI for Local PromptOps with integrated LLM support via Google Vertex AI.

## Features

- **Prompt Management**: Import, add, diff, list versions, and manage prompts
- **Multi-Format Support**: Both `.prompt.md` and `.yaml` formats
- **Version Control**: Track versions, set labels, compare with diff
- **Label-Based Access**: Get prompts by label (`production`, `staging`, `eval`)
- **Evaluations**: Run evals with custom scorers or Vertex AI native metrics
- **Vertex AI Evaluation**: Built-in `text_quality`, `coherence`, `fluency`, `groundedness`
- **LLM Integration**: Built-in Google Vertex AI / Gemini support
- **API Server**: FastAPI server for VS Code extension integration
- **Template Compilation**: Mustache-like syntax with variables, conditionals, loops

## Installation

```bash
cd packages/cli
python3 -m venv .venv
source .venv/bin/activate
pip install -e .
```

## Authentication

The CLI uses Google GenAI SDK for LLM operations:

```bash
# Option 1: Vertex AI (GCP) - recommended for production
gcloud auth application-default login

# Option 2: Gemini API key - quick setup
export GEMINI_API_KEY=your-api-key
# Or: export GOOGLE_API_KEY=your-api-key
```

Check authentication status:

```bash
promptops llm auth
```

## Usage

### Initialize Database

```bash
promptops init
# Creates .promptops/prompts.db
```

### Prompt Management

```bash
# Import a prompt from .prompt.md file
promptops prompt import greeting.prompt.md

# Import from YAML file (supports multiple prompts per file)
promptops prompt import prompts.yaml --prompt stock_market_summary

# Add a prompt with a version message
promptops prompt add --file greeting.prompt.md --msg "Updated greeting format"
promptops prompt add -f prompts.yaml -p stock_market_summary -m "Added metrics"

# Add with label
promptops prompt add -f greeting.prompt.md -m "Fixed tone" -l staging

# Diff file against database version
promptops prompt diff --file greeting.prompt.md
promptops prompt diff -f prompts.yaml -p stock_market_summary
promptops prompt diff -f greeting.prompt.md --version 2

# List all prompts in database
promptops prompt list

# List prompts in a file (useful for YAML files)
promptops prompt list-file prompts.yaml

# Show a specific prompt
promptops prompt show greeting
promptops prompt show greeting --version 2
promptops prompt show greeting --label production

# List all versions of a prompt
promptops prompt versions greeting

# Get prompt by label
promptops prompt get greeting production
promptops prompt get greeting staging --raw  # Raw output for piping

# Set label on a version
promptops prompt label greeting production           # Label latest as production
promptops prompt label greeting staging --version 2  # Label v2 as staging
```

## Prompt File Formats

### Markdown Format (`.prompt.md`)

Single prompt with YAML frontmatter:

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
```

### YAML Format (`.yaml`)

Multiple prompts per file:

```yaml
stock_market_summary:
  system: |
    You are a financial expert. Analyze the provided data.
  user: |
    Please analyze: {{financial_data}}
  description: Stock analysis prompt

macro_summary:
  system: |
    You are an economist specializing in macroeconomic trends.
  user: |
    Analyze these indicators: {{macro_data}}
```

### Evaluations

```bash
# Run an evaluation
promptops eval run path/to/eval.yaml
```

### LLM Commands

```bash
# Test LLM connection
promptops llm test "What is the capital of France?"

# Test with streaming
promptops llm test "Explain Python in 3 sentences" --stream

# Interactive chat
promptops llm chat
promptops llm chat --system "You are a Python expert"

# List available models
promptops llm models

# Check auth status
promptops llm auth
```

### API Server

Start the server for VS Code extension:

```bash
# Default: http://127.0.0.1:8000
promptops serve

# Custom port
promptops serve --port 8765

# Custom database path
promptops serve --db-path /path/to/prompts.db
```

## API Endpoints

When running `promptops serve`, the following endpoints are available:

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/health` | GET | Health check |
| `/info` | GET | Server info and available models |
| `/prompts` | GET | List all prompts |
| `/prompts/import` | POST | Import a prompt file (.prompt.md or .yaml) |
| `/prompts/add` | POST | Add prompt with version message |
| `/prompts/diff` | POST | Diff file against database |
| `/prompts/list-file` | GET | List prompts in a file |
| `/compile` | POST | Compile a prompt template |
| `/llm/generate` | POST | Text generation |
| `/llm/chat` | POST | Chat completion |
| `/llm/compile-and-chat` | POST | Compile + LLM in one call |

## Supported Models

The CLI uses Google Gemini models via Vertex AI or Gemini API:

- `gemini-2.5-flash` (default) - Fast and efficient
- `gemini-2.5-pro` - Most capable
- `gemini-2.0-flash` - Previous generation

## Python SDK Usage

```python
from local_promptops import PromptManager, LLMProvider, create_provider

# Prompt management
with PromptManager(".promptops/prompts.db") as manager:
    prompt = manager.get_prompt("greeting", label="production")
    result = manager.compile(prompt, {"name": "Alice"})
    print(result)

# Direct LLM usage
provider = create_provider()

# Text generation
response = provider.generate("What is Python?")
print(response.text)

# Chat
from local_promptops.llm.provider import Message
messages = [
    Message(role="system", content="You are helpful."),
    Message(role="user", content="Hello!"),
]
response = provider.chat(messages)
print(response.text)

# Streaming
for chunk in provider.generate_stream("Tell me a story"):
    print(chunk, end="")
```

## Vertex AI Evaluation Client

Use Vertex AI's built-in evaluation metrics:

```python
import pandas as pd
from local_promptops.llm import EvaluateClient, create_eval_client

# Create evaluation client
eval_client = create_eval_client()

# Prepare dataset with prompt and response columns
eval_df = pd.DataFrame({
    'prompt': ['What is Python?', 'Explain machine learning'],
    'response': ['Python is a programming language...', 'Machine learning is...'],
    'reference': ['Python is...', 'ML is...'],  # optional
})

# Run evaluation with Vertex AI metrics
result = eval_client.evaluate(
    dataset=eval_df,
    metrics=['text_quality', 'coherence', 'fluency', 'exact_match']
)

print(result.summary_metrics)
print(result.metrics_table)

# Or run inference + evaluation in one call
prompts_df = pd.DataFrame({
    'prompt': ['What is AI?', 'Explain neural networks'],
    'reference': ['AI is...', 'Neural networks are...'],
})
result = eval_client.evaluate_with_inference(
    prompts_df,
    model='gemini-2.5-flash',
    metrics=['text_quality', 'groundedness']
)
```

### Available Metrics

**Standard metrics** (require 'reference' column):
- `exact_match` - Exact string comparison
- `rouge_l_sum` - ROUGE-L score
- `bleu` - BLEU score

**Rubric metrics** (LLM-based):
- `text_quality` - Overall text quality
- `coherence` - Logical coherence
- `fluency` - Language fluency
- `safety` - Content safety
- `groundedness` - Factual grounding
- `general_quality` - General quality

## Evaluation Scorers

Available scorers for eval specs:

- `exact_match` - Exact string comparison
- `contains` - Substring matching
- `regex` - Regular expression matching
- `llm_judge` - LLM-based evaluation with custom criteria
- `semantic_similarity` - LLM-based semantic comparison

### Eval Spec Examples

**Standard mode** (generates responses + scores):

```yaml
name: greeting-eval
prompt: greeting
label: production  # Uses prompt with 'production' label
dataset: test-data
model: gemini-2.5-flash
temperature: 0.1
scorers:
  - type: contains
    value: "Hello"
  - type: llm_judge
    criteria: "Is the response friendly?"
    threshold: 0.8
```

**Vertex AI eval mode** (uses pre-generated responses):

When label is `eval`, the runner skips LLM generation and uses Vertex AI's
native evaluation API. Dataset must have `prompt` and `response` columns.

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

Dataset format for `label: eval`:
```jsonl
{"prompt": "What is Python?", "response": "Python is a language...", "reference": "Python is..."}
{"prompt": "Explain AI", "response": "AI stands for...", "reference": "Artificial Intelligence..."}
```

## Development

```bash
# Install with dev dependencies
pip install -e ".[dev]"

# Run tests
pytest

# Type checking
mypy src/

# Linting
ruff check src/
```

## Project Structure

```
packages/cli/
├── src/local_promptops/
│   ├── __init__.py          # Package exports
│   ├── cli/
│   │   ├── main.py          # CLI entry point
│   │   └── commands/
│   │       ├── init.py      # promptops init
│   │       ├── prompt.py    # promptops prompt
│   │       ├── eval.py      # promptops eval
│   │       ├── serve.py     # promptops serve
│   │       └── llm.py       # promptops llm
│   ├── core/
│   │   ├── compiler.py      # Template compiler
│   │   ├── manager.py       # PromptManager
│   │   ├── parser.py        # Prompt file parser
│   │   └── types.py         # Data types
│   ├── db/
│   │   ├── connection.py    # SQLite connection
│   │   ├── prompts.py       # Prompt queries
│   │   └── schema.py        # Schema & migrations
│   ├── eval/
│   │   ├── runner.py        # Eval runner
│   │   └── scorers.py       # Scoring functions
│   ├── llm/
│   │   ├── __init__.py      # LLM exports
│   │   └── provider.py      # Google Vertex AI provider
│   └── server/
│       └── main.py          # FastAPI server
├── tests/
├── pyproject.toml
└── README.md
```

## License

MIT
