# TypeScript SDK

The TypeScript SDK provides a simple, type-safe interface for reading prompts, compiling templates, and logging runs.

**Scope:** The SDK supports `text` and `chat` prompts. `image` and `realtime` prompts are handled by the CLI evaluation runner or custom tooling.

## Installation

```bash
npm install @local-promptops/sdk
# or
pnpm add @local-promptops/sdk
# or
yarn add @local-promptops/sdk
```

## Quick Start

```typescript
import { PromptManager } from '@local-promptops/sdk';

const manager = new PromptManager('.promptops/prompts.db');

try {
  // Get prompt (defaults to 'production' label)
  const prompt = manager.getPrompt('greeting');

  // Compile with variables
  const message = manager.compile(prompt, { name: 'Alice' });
  console.log(message); // "Hello Alice!"

} finally {
  manager.close();
}
```

### Prompt Config

`PromptRef.config` is the JSON representation of your YAML frontmatter. Only `name` and `type` are required; any additional fields are preserved and returned as-is.

---

## API Reference

### PromptManager

The main class for interacting with prompts.

#### Constructor

```typescript
new PromptManager(dbPath: string)
```

Creates a new PromptManager connected to the SQLite database.

| Parameter | Type | Description |
|-----------|------|-------------|
| `dbPath` | `string` | Path to SQLite database file |

**Example:**
```typescript
const manager = new PromptManager('.promptops/prompts.db');
const manager = new PromptManager('/absolute/path/to/prompts.db');
```

---

#### getPrompt()

```typescript
getPrompt(name: string, options?: GetPromptOptions): PromptRef
```

Gets a prompt by name with optional label or version specification.

| Parameter | Type | Description |
|-----------|------|-------------|
| `name` | `string` | Prompt name |
| `options.label` | `string?` | Label to fetch (default: `'production'`) |
| `options.version` | `number?` | Specific version number |

**Returns:** `PromptRef` object with prompt content and metadata

**Throws:** `Error` if prompt is not found

**Examples:**
```typescript
// Get production version (default)
const prompt = manager.getPrompt('greeting');

// Get by label
const staging = manager.getPrompt('greeting', { label: 'staging' });

// Get specific version
const v2 = manager.getPrompt('greeting', { version: 2 });
```

---

#### compile()

```typescript
compile(prompt: PromptRef, vars: Record<string, unknown>): string | Message[]
```

Compiles a prompt template with variable substitution.

| Parameter | Type | Description |
|-----------|------|-------------|
| `prompt` | `PromptRef` | Prompt reference from `getPrompt()` |
| `vars` | `Record<string, unknown>` | Variables to substitute |

**Returns:**
- `string` for text prompts
- `Message[]` for chat prompts

**Notes:**
- Chat prompts must contain a JSON array of `{ role, content }` messages.

**Throws:** `Error` if required variables are missing

**Examples:**
```typescript
// Text prompt
const text = manager.compile(prompt, { name: 'Alice' });
// "Hello Alice!"

// Chat prompt
const messages = manager.compile(chatPrompt, {
  persona: 'helpful assistant',
  task: 'answer questions'
});
// [{ role: 'system', content: 'You are a helpful assistant...' }, ...]

// Complex variables
const result = manager.compile(prompt, {
  user: { name: 'Bob', premium: true },
  items: ['Apple', 'Banana'],
});
```

---

#### logRun()

```typescript
logRun(params: RunParams): string
```

Logs a run for observability tracking.

| Parameter | Type | Description |
|-----------|------|-------------|
| `params` | `RunParams` | Run parameters (see below) |

**Returns:** Generated run ID (16-character hex string)

**RunParams fields:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `promptVersionId` | `string` | Yes | Version ID from `PromptRef` |
| `input` | `Record<string, unknown>` | Yes | Input variables used |
| `output` | `unknown` | No | LLM output |
| `labelUsed` | `string` | No | Label that was used |
| `latencyMs` | `number` | No | Latency in milliseconds |
| `tokensIn` | `number` | No | Input token count |
| `tokensOut` | `number` | No | Output token count |
| `costUsd` | `number` | No | Cost in USD |
| `status` | `'ok' \| 'error'` | No | Status (default: `'ok'`) |
| `errorText` | `string` | No | Error message if status is `'error'` |
| `metadata` | `Record<string, unknown>` | No | Additional metadata |

**Examples:**
```typescript
// Basic logging
const runId = manager.logRun({
  promptVersionId: prompt.versionId,
  input: { name: 'Alice' },
  output: 'Hello Alice!',
});

// Full metrics
const runId = manager.logRun({
  promptVersionId: prompt.versionId,
  input: { query: 'What is 2+2?' },
  output: 'The answer is 4.',
  labelUsed: 'production',
  latencyMs: 150,
  tokensIn: 10,
  tokensOut: 8,
  costUsd: 0.0001,
  status: 'ok',
  metadata: {
    model: 'gpt-4',
    temperature: 0.7,
    requestId: 'req_123',
  },
});

// Error logging
const runId = manager.logRun({
  promptVersionId: prompt.versionId,
  input: { query: 'test' },
  status: 'error',
  errorText: 'API timeout after 30s',
});
```

---

#### getRun()

```typescript
getRun(runId: string): Run | null
```

Gets a run by ID.

| Parameter | Type | Description |
|-----------|------|-------------|
| `runId` | `string` | Run ID |

**Returns:** `Run` object or `null` if not found

**Example:**
```typescript
const run = manager.getRun('abc123def456');
if (run) {
  console.log(`Status: ${run.status}`);
  console.log(`Latency: ${run.latencyMs}ms`);
  console.log(`Cost: $${run.costUsd}`);
}
```

---

#### listPrompts()

```typescript
listPrompts(): PromptSummary[]
```

Lists all prompts in the database.

**Returns:** Array of `PromptSummary` objects

**Example:**
```typescript
const prompts = manager.listPrompts();
prompts.forEach(p => {
  console.log(`${p.name} (${p.type})`);
});
```

---

#### close()

```typescript
close(): void
```

Closes the database connection. Always call this when done.

**Example:**
```typescript
const manager = new PromptManager('./prompts.db');
try {
  // Use manager...
} finally {
  manager.close();
}
```

---

## Types

### PromptRef

Reference to a specific prompt version.

```typescript
interface PromptRef {
  name: string;              // Prompt name
  versionId: string;         // Version ID (for logging)
  versionInt: number;        // Version number (1, 2, 3...)
  type: 'text' | 'chat';     // Prompt type
  content: string;           // Raw template content
  config: Record<string, unknown>;  // Model config
}
```

### GetPromptOptions

Options for fetching prompts.

```typescript
interface GetPromptOptions {
  label?: string;   // Label to fetch (default: 'production')
  version?: number; // Specific version number
}
```

### Message

Chat message format.

```typescript
interface Message {
  role: 'system' | 'user' | 'assistant';
  content: string;
}
```

### Run

Logged run record.

```typescript
interface Run {
  id: string;
  kind: string;
  promptVersionId: string;
  labelUsed: string | null;
  input: Record<string, unknown>;
  output: unknown;
  startedAt: string;
  finishedAt: string | null;
  latencyMs: number | null;
  tokensIn: number | null;
  tokensOut: number | null;
  costUsd: number | null;
  status: string;
  errorText: string | null;
  metadata: Record<string, unknown> | null;
}
```

---

## Integration Examples

### OpenAI

```typescript
import OpenAI from 'openai';
import { PromptManager } from '@local-promptops/sdk';

const openai = new OpenAI();
const manager = new PromptManager('.promptops/prompts.db');

async function chat(userMessage: string) {
  const prompt = manager.getPrompt('assistant');
  const messages = manager.compile(prompt, {
    persona: 'helpful assistant'
  }) as { role: string; content: string }[];

  // Add user message
  messages.push({ role: 'user', content: userMessage });

  const startTime = Date.now();
  const response = await openai.chat.completions.create({
    model: 'gpt-4',
    messages: messages as any,
  });
  const latencyMs = Date.now() - startTime;

  manager.logRun({
    promptVersionId: prompt.versionId,
    input: { persona: 'helpful assistant', userMessage },
    output: response.choices[0].message.content,
    latencyMs,
    tokensIn: response.usage?.prompt_tokens,
    tokensOut: response.usage?.completion_tokens,
  });

  return response.choices[0].message.content;
}
```

### Anthropic

```typescript
import Anthropic from '@anthropic-ai/sdk';
import { PromptManager } from '@local-promptops/sdk';

const anthropic = new Anthropic();
const manager = new PromptManager('.promptops/prompts.db');

async function ask(question: string) {
  const prompt = manager.getPrompt('assistant');
  const messages = manager.compile(prompt, { task: question });

  const startTime = Date.now();
  const response = await anthropic.messages.create({
    model: 'claude-3-opus-20240229',
    max_tokens: 1024,
    messages: messages as any,
  });
  const latencyMs = Date.now() - startTime;

  manager.logRun({
    promptVersionId: prompt.versionId,
    input: { task: question },
    output: response.content[0].text,
    latencyMs,
    tokensIn: response.usage.input_tokens,
    tokensOut: response.usage.output_tokens,
  });

  return response.content[0].text;
}
```

---

## Error Handling

```typescript
import { PromptManager } from '@local-promptops/sdk';

const manager = new PromptManager('.promptops/prompts.db');

try {
  // Prompt not found
  const prompt = manager.getPrompt('nonexistent');
} catch (error) {
  console.error('Prompt not found:', error.message);
}

try {
  // Version not found
  const prompt = manager.getPrompt('greeting', { version: 99 });
} catch (error) {
  console.error('Version not found:', error.message);
}

try {
  // Missing variables
  const prompt = manager.getPrompt('greeting');
  const result = manager.compile(prompt, {}); // Missing 'name'
} catch (error) {
  console.error('Missing variable:', error.message);
}

manager.close();
```

---

## Best Practices

### 1. Always Close the Manager

```typescript
const manager = new PromptManager('./prompts.db');
try {
  // Use manager...
} finally {
  manager.close();
}
```

### 2. Use Labels for Environment Separation

```typescript
const label = process.env.NODE_ENV === 'production'
  ? 'production'
  : 'staging';

const prompt = manager.getPrompt('greeting', { label });
```

### 3. Log All LLM Calls

```typescript
async function callLLM(prompt: PromptRef, vars: Record<string, unknown>) {
  const compiled = manager.compile(prompt, vars);

  const startTime = Date.now();
  try {
    const response = await llm.call(compiled);

    manager.logRun({
      promptVersionId: prompt.versionId,
      input: vars,
      output: response,
      latencyMs: Date.now() - startTime,
      status: 'ok',
    });

    return response;
  } catch (error) {
    manager.logRun({
      promptVersionId: prompt.versionId,
      input: vars,
      status: 'error',
      errorText: error.message,
      latencyMs: Date.now() - startTime,
    });
    throw error;
  }
}
```

### 4. Cache PromptRef for Repeated Use

```typescript
// Get once at startup
const greetingPrompt = manager.getPrompt('greeting');

// Compile multiple times with different variables
for (const user of users) {
  const message = manager.compile(greetingPrompt, { name: user.name });
  // ...
}
```
