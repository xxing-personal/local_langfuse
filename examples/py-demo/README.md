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
| latest | v3 | Most recent |

## Project Structure

```
py-demo/
├── .promptops/
│   └── prompts.db          # SQLite database
├── scripts/
│   ├── __init__.py
│   └── setup.py            # Database initialization
├── src/
│   ├── __init__.py
│   ├── demo.py             # Basic greeting demo
│   ├── chat.py             # Chat assistant demo
│   ├── summarize.py        # Summarizer demo
│   ├── compare_versions.py # Version comparison
│   └── view_stats.py       # Statistics viewer
├── pyproject.toml
└── README.md
```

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
# Note: CLI is not yet published to npm, use local path:
node ../../packages/cli/dist/index.js label set greeting production 3 --force
```

## Integration Example

```python
from local_promptops import PromptManager, RunParams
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

    # Use result with your LLM...

    # Log the run
    manager.log_run(RunParams(
        prompt_version_id=prompt.version_id,
        input={"name": "Alice"},
        output=result,
        label_used=LABEL,
        latency_ms=150,
    ))
```
