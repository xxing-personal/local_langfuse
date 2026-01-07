# Local PromptOps Python SDK

Lightweight Python SDK for local-first prompt management.

This is a **standalone SDK** for reading prompts and logging runs. For full CLI functionality and LLM integration, use `packages/cli`.

## Installation

```bash
pip install local-promptops
```

Or install from source:

```bash
cd sdk-python
pip install -e .
```

## Usage

```python
from local_promptops import PromptManager, RunParams

# Connect to database
with PromptManager(".promptops/prompts.db") as manager:
    # Get prompt by name (defaults to 'production' label)
    prompt = manager.get_prompt("greeting")
    
    # Or get specific version
    prompt = manager.get_prompt("greeting", version=2)
    
    # Or get by label
    prompt = manager.get_prompt("greeting", label="staging")
    
    # Compile with variables
    result = manager.compile(prompt, {
        "name": "Alice",
        "location": "Paris",
        "interests": ["coding", "AI"],
    })
    
    print(result)
    # Hello Alice!
    # Welcome to Paris.
    # I see you like coding.
    # I see you like AI.
    
    # Log run for observability
    manager.log_run(RunParams(
        prompt_version_id=prompt.version_id,
        input={"name": "Alice"},
        output=result,
        label_used="production",
        latency_ms=150,
        tokens_in=50,
        tokens_out=25,
        cost_usd=0.001,
    ))
```

## Template Syntax

| Feature | Syntax | Example |
|---------|--------|---------|
| Variable | `{{name}}` | `Hello {{name}}!` |
| Nested | `{{user.name}}` | `Hello {{user.name}}!` |
| Conditional | `{{#if cond}}...{{/if}}` | `{{#if premium}}VIP{{/if}}` |
| Else | `{{#if cond}}...{{else}}...{{/if}}` | `{{#if logged_in}}Hi{{else}}Login{{/if}}` |
| Unless | `{{#unless cond}}...{{/unless}}` | `{{#unless muted}}🔔{{/unless}}` |
| Loop | `{{#each items}}...{{/each}}` | `{{#each tags}}#{{this}}{{/each}}` |
| Loop Alias | `{{#each items as \|item\|}}` | `{{#each users as \|u\|}}{{u.name}}{{/each}}` |

## API Reference

### PromptManager

```python
class PromptManager:
    def __init__(self, db_path: str) -> None: ...
    def get_prompt(self, name: str, *, label: str = None, version: int = None) -> PromptRef: ...
    def compile(self, prompt: PromptRef, variables: dict, *, strict: bool = True) -> str | list[Message]: ...
    def log_run(self, params: RunParams) -> str: ...
    def list_prompts(self) -> list[PromptSummary]: ...
    def close(self) -> None: ...
```

### Types

- `PromptRef`: Reference to a prompt version with content
- `RunParams`: Parameters for logging a run
- `Message`: Chat message with role and content

## Comparison with CLI Package

| Feature | `sdk-python` | `packages/cli` |
|---------|--------------|----------------|
| Prompt reading | ✅ | ✅ |
| Template compilation | ✅ | ✅ |
| Run logging | ✅ | ✅ |
| CLI commands | ❌ | ✅ |
| LLM integration | ❌ | ✅ (Google Vertex AI) |
| Evaluation runner | ❌ | ✅ |
| API server | ❌ | ✅ |
| Dependencies | Minimal | Full |

Use `sdk-python` when you only need prompt reading and compilation in your application.

Use `packages/cli` when you need the full CLI, LLM integration, or evaluation features.

## Development

```bash
cd sdk-python
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
pytest
```

## License

MIT
