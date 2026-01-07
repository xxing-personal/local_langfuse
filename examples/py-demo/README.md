# Python Demo

Demo project showing local-promptops Python SDK usage with multiple prompt versions.

## Setup

```bash
# From the monorepo root
cd examples/py-demo

# Install the Python SDK (editable mode)
pip install -e ../../sdk-python

# Initialize database and import prompts
python scripts/setup.py
```

## Demo Scripts

### Basic Demo

```bash
# Run with production prompts (v2)
python -m src.demo

# Run with staging prompts (v3)
PROMPT_LABEL=staging python -m src.demo

# Run with latest prompts
PROMPT_LABEL=latest python -m src.demo
```

### Chat Assistant Demo

```bash
python -m src.chat
```

Shows how to:
- Use chat prompts (type: chat)
- Configure system messages with variables
- Handle message arrays

### Summarizer Demo

```bash
python -m src.summarize
```

Shows how to:
- Use text prompts with longer content
- Control output format with variables
- Pass conditional features

### Compare Versions

```bash
python -m src.compare_versions
```

Shows side-by-side comparison of all three prompt versions.

### View Statistics

```bash
python -m src.view_stats
```

Shows:
- Database overview
- Runs by prompt and label
- Recent run history
- Current label configuration

## Prompt Versions

### greeting

| Version | Features |
|---------|----------|
| v1 | Basic greeting with name |
| v2 | + company, + role conditionals |
| v3 | + interests loop, + emoji, + unless |

### assistant

| Version | Features |
|---------|----------|
| v1 | Static system message |
| v2 | + persona, tone, format variables |
| v3 | + capabilities loop, + constraints, + markdown |

### summarizer

| Version | Features |
|---------|----------|
| v1 | Basic summarization |
| v2 | + length control, + focus area |
| v3 | + audience, + bullet points, + quotes |

## Label Configuration

After setup:

| Label | Version | Purpose |
|-------|---------|---------|
| production | v2 | Stable, tested |
| staging | v3 | Testing new features |
| eval | - | Vertex AI eval mode (skips LLM generation) |
| latest | v3 | Most recent |

## Project Structure

```
py-demo/
├── .promptops/
│   └── prompts.db          # SQLite database
├── scripts/
│   ├── __init__.py
│   ├── setup.py                # Database initialization
│   ├── run_vertexai_eval.py    # Vertex AI evaluation demo
│   └── prompt_workflow.py      # Full prompt workflow demo
├── src/
│   ├── __init__.py
│   ├── demo.py             # Basic greeting demo
│   ├── chat.py             # Chat assistant demo
│   ├── summarize.py        # Summarizer demo
│   ├── compare_versions.py # Version comparison
│   ├── view_stats.py       # Statistics viewer
│   └── export_runs.py      # Export runs to JSONL
├── pyproject.toml
└── README.md
```

## New Demo Scripts

### Vertex AI Evaluation

```bash
python scripts/run_vertexai_eval.py
```

Demonstrates:
- Creating an `EvaluateClient`
- Preparing evaluation DataFrames
- Running Vertex AI native evaluation metrics
- Viewing summary metrics and detailed results

### Prompt Workflow

```bash
python scripts/prompt_workflow.py
```

Demonstrates the complete CLI workflow:
1. List prompts in YAML file
2. Import prompts from YAML
3. Add versions with messages
4. Set labels (production, staging, eval)
5. List versions with labels
6. Get prompt by label
7. Diff file vs database

## Workflow Example

```bash
# 1. Start with production
python -m src.demo
# Uses v2, logs run to database

# 2. Test new version in staging
PROMPT_LABEL=staging python -m src.demo
# Uses v3, logs run with staging label

# 3. Compare outputs
python -m src.compare_versions
# See all versions side by side

# 4. View metrics
python -m src.view_stats
# See run counts, latency, etc.

# 5. Promote staging to production (CLI)
promptops prompt label greeting production --version 3
```

## Integration Example

### Prompt Management

```python
from local_promptops import PromptManager, create_provider
import os

# Get label from environment
LABEL = os.environ.get("PROMPT_LABEL", "production")

with PromptManager(".promptops/prompts.db") as manager:
    # Get prompt by label
    prompt = manager.get_prompt("greeting", label=LABEL)

    # Compile with variables
    result = manager.compile(prompt, {
        "name": "Alice",
        "company": "TechCorp",
        "interests": ["AI", "Python"],
    })

    # Use with LLM provider
    provider = create_provider()
    response = provider.generate(str(result))
    print(response.text)
```

### Vertex AI Evaluation

```python
import pandas as pd
from local_promptops.llm import create_eval_client

# Create evaluation client
eval_client = create_eval_client()

# Prepare evaluation dataset
eval_df = pd.DataFrame({
    'prompt': ['What is Python?', 'Explain AI'],
    'response': ['Python is a programming language...', 'AI is...'],
    'reference': ['Python is...', 'AI stands for...'],
})

# Run Vertex AI evaluation
result = eval_client.evaluate(
    dataset=eval_df,
    metrics=['text_quality', 'coherence', 'fluency']
)

print(result.summary_metrics)
```
