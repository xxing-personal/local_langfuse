# Local PromptOps Documentation

Welcome to the Local PromptOps documentation. This guide covers managing prompts locally with version control, evaluation, and observability.

## Table of Contents

### Getting Started
- [Quick Start Guide](./getting-started.md) - Get up and running quickly
- [Installation](./installation.md) - Detailed installation instructions
- [Core Concepts](./concepts.md) - Prompts, versions, and labels

### User Guides
- [CLI Reference](./cli-reference.md) - Command-line usage
- [Template Syntax](./template-syntax.md) - Variables, conditionals, loops
- [Evaluation Guide](./evaluation.md) - Datasets, specs, and scorers

### SDK Documentation
- [Python SDK](./sdk-python.md) - Python integration

### Reference
- [Database Schema](./database-schema.md) - SQLite table structures
- [Architecture](./architecture.md) - System design and components
- [Codebase Map](./codebase-map.md) - Repo layout and entry points
- [Configuration](./configuration.md) - Settings and customization

### Integration
- [VS Code Extension](./vscode-extension.md) - IDE integration guide
- [LLM Integration](./llm-integration.md) - Google Vertex AI / Gemini
- [Runs and Observability](./runs-observability.md) - Run logging and tracking

---

## What is Local PromptOps?

Local PromptOps is a local-first toolkit for:

- **Prompt versioning** with immutable versions and movable labels
- **Template compilation** with variables, conditionals, and loops
- **LLM integration** via Google Vertex AI / Gemini models
- **Evaluation runs** with multiple scorers including LLM judge
- **Observability logging** via SDKs (runs, latency, tokens, cost)
- **VS Code extension** for browsing and editing prompts

All data is stored locally in SQLite. No cloud services are required for prompt management.

## Quick Example

```bash
# Initialize database
promptops init

# Import a prompt
promptops prompt import greeting.prompt.md

# Test LLM integration
promptops llm test "Hello, world!"

# Run an evaluation
promptops eval run my-eval.yaml
```

```python
# Use in your application
from local_promptops import PromptManager, create_provider

# Prompt management
with PromptManager('.promptops/prompts.db') as manager:
    prompt = manager.get_prompt('greeting')
    message = manager.compile(prompt, {'name': 'Alice'})
    # "Hello Alice!"

# Direct LLM usage
provider = create_provider()
response = provider.generate("What is Python?")
print(response.text)
```

## Architecture Overview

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

## Key Design Principles

### 1. Local-First
All data lives in your repository. No cloud sync, no vendor lock-in.

### 2. Immutable Versions
Once created, prompt versions never change. This ensures reproducibility and auditability.

### 3. Label-Based Deployment
Labels are movable pointers to versions. Move `production` from v1 to v2 without changing application code.

### 4. Hybrid Architecture
- **Fast reads**: Direct SQLite access in TypeScript extension
- **Consistent LLM**: All LLM calls route through Python backend

### 5. Observable by Default
Every LLM call can be logged with full context for debugging and cost tracking.

## LLM Integration

Local PromptOps uses Google Vertex AI / Gemini for LLM operations:

```bash
# Authentication options:

# Option 1: Vertex AI (GCP)
gcloud auth application-default login

# Option 2: Gemini API key
export GEMINI_API_KEY=your-api-key
```

Available models:
- `gemini-2.5-flash` (default) - Fast and efficient
- `gemini-2.5-pro` - Most capable
- `gemini-2.0-flash` - Previous generation

## Packages

| Package | Description | Language |
|---------|-------------|----------|
| `packages/cli` | CLI + Core + LLM + Server | Python |
| `packages/extension` | VS Code extension | TypeScript |
| `sdk-python` | Lightweight SDK | Python |

## Next Steps

1. [Quick Start Guide](./getting-started.md) - Set up your first prompt
2. [Core Concepts](./concepts.md) - Understand versioning and labels
3. [CLI Reference](./cli-reference.md) - Full command documentation
4. [LLM Integration](./llm-integration.md) - Configure Google Vertex AI
