# Python SDK

The Python SDK provides a Pythonic interface for reading prompts, compiling templates, and logging runs.

**Scope:** The SDK supports `text` and `chat` prompts. `image` and `realtime` prompts are handled by the CLI evaluation runner or custom tooling.

## Installation

```bash
pip install local-promptops

# With development dependencies
pip install local-promptops[dev]
```

**Requirements:** Python 3.9+

## Quick Start

```python
from local_promptops import PromptManager, RunParams

# Using context manager (recommended)
with PromptManager(".promptops/prompts.db") as manager:
    # Get prompt (defaults to 'production' label)
    prompt = manager.get_prompt("greeting")

    # Compile with variables
    message = manager.compile(prompt, {"name": "Alice"})
    print(message)  # "Hello Alice!"
```

### Prompt Config

`PromptRef.config` is the JSON representation of your YAML frontmatter. Only `name` and `type` are required; any additional fields are preserved and returned as-is.

---

## API Reference

### PromptManager

The main class for interacting with prompts.

#### Constructor

```python
PromptManager(db_path: str)
```

Creates a new PromptManager connected to the SQLite database.

| Parameter | Type | Description |
|-----------|------|-------------|
| `db_path` | `str` | Path to SQLite database file |

**Example:**
```python
manager = PromptManager(".promptops/prompts.db")
manager = PromptManager("/absolute/path/to/prompts.db")
```

---

#### get_prompt()

```python
get_prompt(
    name: str,
    *,
    label: str | None = None,
    version: int | None = None
) -> PromptRef
```

Gets a prompt by name with optional label or version specification.

| Parameter | Type | Description |
|-----------|------|-------------|
| `name` | `str` | Prompt name |
| `label` | `str \| None` | Label to fetch (default: `'production'`) |
| `version` | `int \| None` | Specific version number |

**Returns:** `PromptRef` dataclass with prompt content and metadata

**Raises:** `ValueError` if prompt is not found

**Examples:**
```python
# Get production version (default)
prompt = manager.get_prompt("greeting")

# Get by label
staging = manager.get_prompt("greeting", label="staging")

# Get specific version
v2 = manager.get_prompt("greeting", version=2)
```

---

#### compile()

```python
compile(
    prompt: PromptRef,
    variables: dict[str, Any],
    *,
    strict: bool = True
) -> str | list[Message]
```

Compiles a prompt template with variable substitution.

| Parameter | Type | Description |
|-----------|------|-------------|
| `prompt` | `PromptRef` | Prompt reference from `get_prompt()` |
| `variables` | `dict[str, Any]` | Variables to substitute |
| `strict` | `bool` | Raise error on missing variables (default: `True`) |

**Returns:**
- `str` for text prompts
- `list[Message]` for chat prompts

**Notes:**
- Chat prompts must contain a JSON array of `{role, content}` messages.
- The Python template engine supports a subset of the TypeScript/core syntax. See `template-syntax.md` for compatibility notes.

**Raises:** `ValueError` if required variables are missing (strict mode)

**Examples:**
```python
# Text prompt
text = manager.compile(prompt, {"name": "Alice"})
# "Hello Alice!"

# Chat prompt
messages = manager.compile(chat_prompt, {
    "persona": "helpful assistant",
    "task": "answer questions"
})
# [{"role": "system", "content": "You are a helpful assistant..."}, ...]

# Non-strict mode (leaves missing variables as-is)
text = manager.compile(prompt, {}, strict=False)
# "Hello {{name}}!"

# Complex variables
result = manager.compile(prompt, {
    "user": {"name": "Bob", "premium": True},
    "items": ["Apple", "Banana"],
})
```

---

#### log_run()

```python
log_run(params: RunParams) -> str
```

Logs a run for observability tracking.

| Parameter | Type | Description |
|-----------|------|-------------|
| `params` | `RunParams` | Run parameters (see below) |

**Returns:** Generated run ID (16-character hex string)

**RunParams fields:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `prompt_version_id` | `str` | Yes | Version ID from `PromptRef` |
| `input` | `dict[str, Any]` | Yes | Input variables used |
| `output` | `Any` | No | LLM output |
| `label_used` | `str \| None` | No | Label that was used |
| `latency_ms` | `int \| None` | No | Latency in milliseconds |
| `tokens_in` | `int \| None` | No | Input token count |
| `tokens_out` | `int \| None` | No | Output token count |
| `cost_usd` | `float \| None` | No | Cost in USD |
| `status` | `str` | No | `'ok'` or `'error'` (default: `'ok'`) |
| `error_text` | `str \| None` | No | Error message if status is `'error'` |
| `metadata` | `dict[str, Any] \| None` | No | Additional metadata |

**Examples:**
```python
from local_promptops import RunParams

# Basic logging
run_id = manager.log_run(RunParams(
    prompt_version_id=prompt.version_id,
    input={"name": "Alice"},
    output="Hello Alice!",
))

# Full metrics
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
        "request_id": "req_123",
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

---

#### get_run()

```python
get_run(run_id: str) -> Run | None
```

Gets a run by ID.

| Parameter | Type | Description |
|-----------|------|-------------|
| `run_id` | `str` | Run ID |

**Returns:** `Run` dataclass or `None` if not found

**Example:**
```python
run = manager.get_run("abc123def456")
if run:
    print(f"Status: {run.status}")
    print(f"Latency: {run.latency_ms}ms")
    print(f"Cost: ${run.cost_usd}")
```

---

#### list_prompts()

```python
list_prompts() -> list[PromptSummary]
```

Lists all prompts in the database.

**Returns:** List of `PromptSummary` dataclasses

**Example:**
```python
prompts = manager.list_prompts()
for p in prompts:
    print(f"{p.name} ({p.type})")
```

---

#### close()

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

---

### Context Manager

The recommended way to use `PromptManager`:

```python
with PromptManager(".promptops/prompts.db") as manager:
    prompt = manager.get_prompt("greeting")
    result = manager.compile(prompt, {"name": "World"})
    # Connection automatically closed when exiting block
```

---

## Types

### PromptRef

Reference to a specific prompt version.

```python
@dataclass
class PromptRef:
    name: str              # Prompt name
    version_id: str        # Version ID (for logging)
    version_int: int       # Version number (1, 2, 3...)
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

---

## Integration Examples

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

---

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

---

## Best Practices

### 1. Use Context Manager

```python
# Good
with PromptManager("./prompts.db") as manager:
    # Use manager...
    pass

# Avoid
manager = PromptManager("./prompts.db")
# ... if error occurs, connection may not be closed
manager.close()
```

### 2. Use Labels for Environment Separation

```python
import os

label = "production" if os.environ.get("ENV") == "production" else "staging"
prompt = manager.get_prompt("greeting", label=label)
```

### 3. Log All LLM Calls

```python
import time
from local_promptops import RunParams

def call_llm(manager, prompt, variables):
    compiled = manager.compile(prompt, variables)

    start_time = time.time()
    try:
        response = llm.call(compiled)

        manager.log_run(RunParams(
            prompt_version_id=prompt.version_id,
            input=variables,
            output=response,
            latency_ms=int((time.time() - start_time) * 1000),
            status="ok",
        ))

        return response
    except Exception as e:
        manager.log_run(RunParams(
            prompt_version_id=prompt.version_id,
            input=variables,
            status="error",
            error_text=str(e),
            latency_ms=int((time.time() - start_time) * 1000),
        ))
        raise
```

### 4. Cache PromptRef for Repeated Use

```python
with PromptManager(".promptops/prompts.db") as manager:
    # Get once at startup
    greeting_prompt = manager.get_prompt("greeting")

    # Compile multiple times with different variables
    for user in users:
        message = manager.compile(greeting_prompt, {"name": user.name})
        # ...
```

---

## Testing

```bash
# Install dev dependencies
pip install local-promptops[dev]

# Run tests
pytest tests/ -v

# Run with coverage
pytest tests/ --cov=local_promptops
```
