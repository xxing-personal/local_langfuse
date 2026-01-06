# local-promptops

Python SDK for local-first prompt management, compilation, and observability.

## Installation

```bash
pip install local-promptops
```

For development:
```bash
pip install local-promptops[dev]
```

## Quick Start

```python
from local_promptops import PromptManager, RunParams

# Using context manager (recommended)
with PromptManager(".promptops/prompts.db") as manager:
    # Get prompt by name (uses 'production' label by default)
    prompt = manager.get_prompt("greeting")

    # Compile with variables
    result = manager.compile(prompt, {"name": "World"})
    print(result)  # "Hello World!"

    # Log the run for observability
    run_id = manager.log_run(RunParams(
        prompt_version_id=prompt.version_id,
        input={"name": "World"},
        output=result,
        label_used="production",
    ))
```

## API Reference

### PromptManager

The main class for interacting with prompts.

#### Constructor

```python
PromptManager(db_path: str)
```

Creates a new PromptManager connected to the specified SQLite database.

**Parameters:**
- `db_path`: Path to the SQLite database file

**Example:**
```python
manager = PromptManager("./prompts.db")
```

#### get_prompt

```python
get_prompt(
    name: str,
    *,
    label: str | None = None,
    version: int | None = None
) -> PromptRef
```

Gets a prompt by name with optional label or version specification.

**Parameters:**
- `name`: The prompt name
- `label`: Label to fetch (default: `'production'`)
- `version`: Specific version number to fetch

**Returns:** `PromptRef` with prompt content and metadata

**Raises:** `ValueError` if prompt is not found

**Examples:**
```python
# Get production version (default)
prompt = manager.get_prompt("greeting")

# Get by specific label
staging = manager.get_prompt("greeting", label="staging")

# Get by specific version
v2 = manager.get_prompt("greeting", version=2)
```

#### compile

```python
compile(
    prompt: PromptRef,
    variables: dict[str, Any],
    *,
    strict: bool = True
) -> str | list[Message]
```

Compiles a prompt with variable substitution.

**Parameters:**
- `prompt`: Prompt reference from `get_prompt()`
- `variables`: Variables to substitute
- `strict`: If `True`, raise error on missing variables (default: `True`)

**Returns:**
- `str` for text prompts
- `list[Message]` for chat prompts

**Examples:**
```python
# Text prompt
text = manager.compile(prompt, {"name": "Alice"})
# "Hello Alice!"

# Chat prompt
messages = manager.compile(chat_prompt, {"persona": "assistant"})
# [{"role": "system", "content": "You are assistant."}, ...]

# Non-strict mode (leaves missing variables as-is)
text = manager.compile(prompt, {}, strict=False)
# "Hello {{name}}!"
```

#### log_run

```python
log_run(params: RunParams) -> str
```

Logs a run for observability tracking.

**Parameters:** `RunParams` with the following fields:
- `prompt_version_id`: The version ID from `PromptRef`
- `input`: Input variables used (dict)
- `output`: Output from LLM (optional)
- `label_used`: Label that was used (optional)
- `latency_ms`: Latency in milliseconds (optional)
- `tokens_in`: Input tokens (optional)
- `tokens_out`: Output tokens (optional)
- `cost_usd`: Cost in USD (optional)
- `status`: `'ok'` or `'error'` (default: `'ok'`)
- `error_text`: Error message if status is `'error'` (optional)
- `metadata`: Additional metadata dict (optional)

**Returns:** Generated run ID (16-char hex string)

**Examples:**
```python
# Basic logging
run_id = manager.log_run(RunParams(
    prompt_version_id=prompt.version_id,
    input={"name": "Alice"},
    output="Hello Alice!",
))

# Full metrics logging
run_id = manager.log_run(RunParams(
    prompt_version_id=prompt.version_id,
    input={"query": "What is 2+2?"},
    output="The answer is 4.",
    label_used="production",
    latency_ms=150,
    tokens_in=10,
    tokens_out=8,
    cost_usd=0.0001,
    status="ok",
    metadata={
        "model": "gpt-4",
        "temperature": 0.7,
    },
))

# Error logging
run_id = manager.log_run(RunParams(
    prompt_version_id=prompt.version_id,
    input={"query": "test"},
    status="error",
    error_text="API timeout after 30s",
))
```

#### get_run

```python
get_run(run_id: str) -> Run | None
```

Gets a run by ID.

**Parameters:**
- `run_id`: The run ID

**Returns:** `Run` record or `None` if not found

**Example:**
```python
run = manager.get_run("abc123def456")
if run:
    print(f"Status: {run.status}")
    print(f"Latency: {run.latency_ms}ms")
```

#### list_prompts

```python
list_prompts() -> list[PromptSummary]
```

Lists all prompts in the database.

**Returns:** List of prompt summaries

**Example:**
```python
prompts = manager.list_prompts()
for p in prompts:
    print(f"{p.name} ({p.type})")
```

#### close

```python
close() -> None
```

Closes the database connection. Called automatically when using context manager.

**Example:**
```python
manager = PromptManager("./prompts.db")
# ... use manager ...
manager.close()
```

### Context Manager

The recommended way to use `PromptManager` is with a context manager:

```python
with PromptManager("./prompts.db") as manager:
    prompt = manager.get_prompt("greeting")
    # ... connection automatically closed when exiting block
```

## Types

### PromptRef

Reference to a specific prompt version.

```python
@dataclass
class PromptRef:
    name: str              # Prompt name
    version_id: str        # Version ID (for logging runs)
    version_int: int       # Version number (1, 2, 3, ...)
    type: str              # 'text' or 'chat'
    content: str           # Raw template content
    config: dict           # Model config (temperature, etc.)
```

### RunParams

Parameters for logging runs.

```python
@dataclass
class RunParams:
    prompt_version_id: str
    input: dict[str, Any]
    output: Any = None
    label_used: str | None = None
    latency_ms: int | None = None
    tokens_in: int | None = None
    tokens_out: int | None = None
    cost_usd: float | None = None
    status: str = "ok"  # 'ok' or 'error'
    error_text: str | None = None
    metadata: dict[str, Any] | None = None
```

### Run

A logged run record.

```python
@dataclass
class Run:
    id: str
    kind: str
    prompt_version_id: str
    label_used: str | None
    input: dict[str, Any]
    output: Any
    started_at: str
    finished_at: str | None
    latency_ms: int | None
    tokens_in: int | None
    tokens_out: int | None
    cost_usd: float | None
    status: str
    error_text: str | None
    metadata: dict[str, Any] | None
```

### Message

Chat message type.

```python
class Message(TypedDict):
    role: str      # 'system', 'user', or 'assistant'
    content: str
```

### PromptSummary

Summary of a prompt.

```python
@dataclass
class PromptSummary:
    name: str
    type: str
    description: str | None
    created_at: str
    updated_at: str
```

## Template Syntax

The SDK supports Mustache-like template syntax:

| Feature | Syntax | Example |
|---------|--------|---------|
| Variable | `{{name}}` | `Hello {{name}}!` |
| Nested | `{{user.name}}` | `Hello {{user.name}}!` |
| Conditional | `{{#if cond}}...{{/if}}` | `{{#if premium}}VIP{{/if}}` |
| Else | `{{#if cond}}...{{else}}...{{/if}}` | `{{#if logged}}Hi{{else}}Login{{/if}}` |
| Unless | `{{#unless cond}}...{{/unless}}` | `{{#unless muted}}🔔{{/unless}}` |
| Loop | `{{#each items}}...{{/each}}` | `{{#each tags}}#{{this}}{{/each}}` |
| Loop Alias | `{{#each items as \|i\|}}` | `{{#each users as \|u\|}}{{u.name}}{{/each}}` |

### Examples

```python
from local_promptops.compiler import compile_template

# Simple variable
result = compile_template("Hello {{name}}!", {"name": "Alice"})
# "Hello Alice!"

# Nested variable
result = compile_template("Hello {{user.name}}!", {"user": {"name": "Bob"}})
# "Hello Bob!"

# Conditional
result = compile_template(
    "{{#if premium}}Welcome VIP!{{else}}Welcome!{{/if}}",
    {"premium": True}
)
# "Welcome VIP!"

# Loop
result = compile_template(
    "{{#each items}}• {{this}}\n{{/each}}",
    {"items": ["Apple", "Banana", "Cherry"]}
)
# "• Apple\n• Banana\n• Cherry\n"

# Loop with alias
result = compile_template(
    "{{#each users as |user|}}{{user.name}} ({{user.email}})\n{{/each}}",
    {"users": [{"name": "Alice", "email": "alice@example.com"}]}
)
```

## Complete Example

```python
import time
from local_promptops import PromptManager, RunParams

def main():
    with PromptManager(".promptops/prompts.db") as manager:
        # Get the production prompt
        prompt = manager.get_prompt("greeting")
        print(f"Using {prompt.name} v{prompt.version_int}")

        # Compile with variables
        variables = {
            "name": "Alice",
            "location": "San Francisco",
            "interests": ["AI", "coding", "coffee"],
        }

        compiled = manager.compile(prompt, variables)
        print(f"Compiled: {compiled}")

        # Simulate LLM call
        start_time = time.time()
        # response = openai.chat.completions.create(...)
        response_content = "Hello Alice! Great to meet someone from SF."
        latency_ms = int((time.time() - start_time) * 1000)

        # Log the run
        run_id = manager.log_run(RunParams(
            prompt_version_id=prompt.version_id,
            input=variables,
            output=response_content,
            label_used="production",
            latency_ms=latency_ms,
            tokens_in=50,
            tokens_out=15,
            cost_usd=0.0001,
            metadata={
                "model": "gpt-4",
                "temperature": 0.7,
            },
        ))

        print(f"Run logged: {run_id}")

        # List all prompts
        prompts = manager.list_prompts()
        print(f"\nAvailable prompts: {', '.join(p.name for p in prompts)}")

if __name__ == "__main__":
    main()
```

## Integration with LLM Providers

### OpenAI

```python
import time
from openai import OpenAI
from local_promptops import PromptManager, RunParams

client = OpenAI()

with PromptManager(".promptops/prompts.db") as manager:
    prompt = manager.get_prompt("assistant")
    messages = manager.compile(prompt, {"persona": "helpful assistant"})

    start_time = time.time()
    response = client.chat.completions.create(
        model="gpt-4",
        messages=messages,
    )
    latency_ms = int((time.time() - start_time) * 1000)

    manager.log_run(RunParams(
        prompt_version_id=prompt.version_id,
        input={"persona": "helpful assistant"},
        output=response.choices[0].message.content,
        latency_ms=latency_ms,
        tokens_in=response.usage.prompt_tokens,
        tokens_out=response.usage.completion_tokens,
    ))
```

### Anthropic

```python
import time
from anthropic import Anthropic
from local_promptops import PromptManager, RunParams

client = Anthropic()

with PromptManager(".promptops/prompts.db") as manager:
    prompt = manager.get_prompt("assistant")
    messages = manager.compile(prompt, {"task": "help with code"})

    start_time = time.time()
    response = client.messages.create(
        model="claude-3-opus-20240229",
        max_tokens=1024,
        messages=messages,
    )
    latency_ms = int((time.time() - start_time) * 1000)

    manager.log_run(RunParams(
        prompt_version_id=prompt.version_id,
        input={"task": "help with code"},
        output=response.content[0].text,
        latency_ms=latency_ms,
        tokens_in=response.usage.input_tokens,
        tokens_out=response.usage.output_tokens,
    ))
```

### LangChain

```python
from langchain_openai import ChatOpenAI
from langchain_core.messages import HumanMessage, SystemMessage
from local_promptops import PromptManager, RunParams

with PromptManager(".promptops/prompts.db") as manager:
    prompt = manager.get_prompt("assistant")
    compiled_messages = manager.compile(prompt, {"persona": "helpful"})

    # Convert to LangChain format
    lc_messages = []
    for msg in compiled_messages:
        if msg["role"] == "system":
            lc_messages.append(SystemMessage(content=msg["content"]))
        elif msg["role"] == "user":
            lc_messages.append(HumanMessage(content=msg["content"]))

    llm = ChatOpenAI(model="gpt-4")
    response = llm.invoke(lc_messages)

    manager.log_run(RunParams(
        prompt_version_id=prompt.version_id,
        input={"persona": "helpful"},
        output=response.content,
    ))
```

## Error Handling

```python
from local_promptops import PromptManager

with PromptManager(".promptops/prompts.db") as manager:
    # Prompt not found
    try:
        prompt = manager.get_prompt("nonexistent")
    except ValueError as e:
        print(f"Prompt not found: {e}")

    # Version not found
    try:
        prompt = manager.get_prompt("greeting", version=99)
    except ValueError as e:
        print(f"Version not found: {e}")

    # Missing variables (strict mode)
    prompt = manager.get_prompt("greeting")
    try:
        result = manager.compile(prompt, {})  # Missing 'name'
    except ValueError as e:
        print(f"Missing variable: {e}")

    # Non-strict mode
    result = manager.compile(prompt, {}, strict=False)
    print(result)  # "Hello {{name}}!"
```

## SDK Design

### Read-Only by Design

The SDK is intentionally **read-only** for prompt management:
- **No `set_label()`**: Labels are managed via CLI or VS Code extension
- **No `create_prompt()`**: Prompts are imported via CLI

This design prevents applications from programmatically changing deployment state at runtime, which could lead to unpredictable infrastructure behavior.

### Label Management Workflow

```bash
# CLI: Label management is a deployment/admin task
npx promptops import greeting.prompt.md --label staging
npx promptops label set greeting production 3 --force
```

```python
# SDK: Read prompts, compile, log runs
prompt = manager.get_prompt("greeting", label="staging")
result = manager.compile(prompt, variables)
manager.log_run(RunParams(prompt_version_id=prompt.version_id, ...))
```

### Default Label

When calling `get_prompt()` without specifying a label, the SDK defaults to `'production'`:

```python
# These are equivalent:
manager.get_prompt("greeting")
manager.get_prompt("greeting", label="production")
```

> **Note:** `'latest'` is auto-updated when new versions are imported, but is NOT the default retrieval label. Use `'production'` for stable deployments.

## Testing

```bash
# Install dev dependencies
pip install local-promptops[dev]

# Run tests
pytest tests/ -v

# Run with coverage
pytest tests/ --cov=local_promptops
```

## License

MIT
