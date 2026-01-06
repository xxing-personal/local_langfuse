# @local-promptops/sdk

TypeScript SDK for local-first prompt management, compilation, and observability.

## Installation

```bash
npm install @local-promptops/sdk
# or
pnpm add @local-promptops/sdk
```

## Quick Start

```typescript
import { PromptManager } from '@local-promptops/sdk';

// Create manager
const manager = new PromptManager('.promptops/prompts.db');

// Get prompt by name (uses 'production' label by default)
const prompt = manager.getPrompt('greeting');

// Compile with variables
const result = manager.compile(prompt, { name: 'World' });
console.log(result); // "Hello World!"

// Log the run for observability
const runId = manager.logRun({
  promptVersionId: prompt.versionId,
  input: { name: 'World' },
  output: result,
  labelUsed: 'production',
});

// Clean up
manager.close();
```

## API Reference

### PromptManager

The main class for interacting with prompts.

#### Constructor

```typescript
new PromptManager(dbPath: string)
```

Creates a new PromptManager connected to the specified SQLite database.

**Parameters:**
- `dbPath`: Path to the SQLite database file

**Example:**
```typescript
const manager = new PromptManager('./prompts.db');
```

#### getPrompt

```typescript
getPrompt(name: string, options?: GetPromptOptions): PromptRef
```

Gets a prompt by name with optional label or version specification.

**Parameters:**
- `name`: The prompt name
- `options.label`: Label to fetch (default: `'production'`)
- `options.version`: Specific version number to fetch

**Returns:** `PromptRef` with prompt content and metadata

**Throws:** `Error` if prompt is not found

**Examples:**
```typescript
// Get production version (default)
const prompt = manager.getPrompt('greeting');

// Get by specific label
const staging = manager.getPrompt('greeting', { label: 'staging' });

// Get by specific version
const v2 = manager.getPrompt('greeting', { version: 2 });
```

#### compile

```typescript
compile(prompt: PromptRef, vars: Record<string, unknown>): string | Message[]
```

Compiles a prompt with variable substitution.

**Parameters:**
- `prompt`: Prompt reference from `getPrompt()`
- `vars`: Variables to substitute

**Returns:**
- `string` for text prompts
- `Message[]` for chat prompts

**Examples:**
```typescript
// Text prompt
const text = manager.compile(prompt, { name: 'Alice' });
// "Hello Alice!"

// Chat prompt
const messages = manager.compile(chatPrompt, { persona: 'assistant' });
// [{ role: 'system', content: 'You are assistant.' }, ...]
```

#### logRun

```typescript
logRun(params: RunParams): string
```

Logs a run for observability tracking.

**Parameters:**
- `params.promptVersionId`: The version ID from `PromptRef`
- `params.input`: Input variables used
- `params.output`: Output from LLM (optional)
- `params.labelUsed`: Label that was used (optional)
- `params.latencyMs`: Latency in milliseconds (optional)
- `params.tokensIn`: Input tokens (optional)
- `params.tokensOut`: Output tokens (optional)
- `params.costUsd`: Cost in USD (optional)
- `params.status`: `'ok'` or `'error'` (default: `'ok'`)
- `params.errorText`: Error message if status is `'error'` (optional)
- `params.metadata`: Additional metadata (optional)

**Returns:** Generated run ID (16-char hex string)

**Examples:**
```typescript
// Basic logging
const runId = manager.logRun({
  promptVersionId: prompt.versionId,
  input: { name: 'Alice' },
  output: 'Hello Alice!',
});

// Full metrics logging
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

#### getRun

```typescript
getRun(runId: string): Run | null
```

Gets a run by ID.

**Parameters:**
- `runId`: The run ID

**Returns:** Run record or `null` if not found

**Example:**
```typescript
const run = manager.getRun('abc123def456');
if (run) {
  console.log(`Status: ${run.status}`);
  console.log(`Latency: ${run.latencyMs}ms`);
}
```

#### listPrompts

```typescript
listPrompts(): PromptSummary[]
```

Lists all prompts in the database.

**Returns:** Array of prompt summaries

**Example:**
```typescript
const prompts = manager.listPrompts();
prompts.forEach(p => {
  console.log(`${p.name} (${p.type})`);
});
```

#### close

```typescript
close(): void
```

Closes the database connection. Call this when done using the manager.

**Example:**
```typescript
manager.close();
```

## Types

### PromptRef

Reference to a specific prompt version.

```typescript
interface PromptRef {
  name: string;              // Prompt name
  versionId: string;         // Version ID (for logging runs)
  versionInt: number;        // Version number (1, 2, 3, ...)
  type: 'text' | 'chat';     // Prompt type
  content: string;           // Raw template content
  config: Record<string, unknown>;  // Model config (temperature, etc.)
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

### RunParams

Parameters for logging runs.

```typescript
interface RunParams {
  promptVersionId: string;
  input: Record<string, unknown>;
  output?: unknown;
  labelUsed?: string;
  latencyMs?: number;
  tokensIn?: number;
  tokensOut?: number;
  costUsd?: number;
  status?: 'ok' | 'error';
  errorText?: string;
  metadata?: Record<string, unknown>;
}
```

### Message

Chat message type.

```typescript
interface Message {
  role: 'system' | 'user' | 'assistant';
  content: string;
}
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

## Complete Example

```typescript
import { PromptManager } from '@local-promptops/sdk';

async function main() {
  const manager = new PromptManager('.promptops/prompts.db');

  try {
    // Get the production prompt
    const prompt = manager.getPrompt('greeting');
    console.log(`Using ${prompt.name} v${prompt.versionInt}`);

    // Compile with variables
    const variables = {
      name: 'Alice',
      location: 'San Francisco',
      interests: ['AI', 'coding', 'coffee'],
    };

    const compiled = manager.compile(prompt, variables);
    console.log('Compiled:', compiled);

    // Simulate LLM call
    const startTime = Date.now();
    // const response = await openai.chat.completions.create({ ... });
    const response = { content: 'Hello Alice! Great to meet someone from SF.' };
    const latencyMs = Date.now() - startTime;

    // Log the run
    const runId = manager.logRun({
      promptVersionId: prompt.versionId,
      input: variables,
      output: response.content,
      labelUsed: 'production',
      latencyMs,
      tokensIn: 50,
      tokensOut: 15,
      costUsd: 0.0001,
      metadata: {
        model: 'gpt-4',
        temperature: 0.7,
      },
    });

    console.log(`Run logged: ${runId}`);

    // List all prompts
    const prompts = manager.listPrompts();
    console.log(`\nAvailable prompts: ${prompts.map(p => p.name).join(', ')}`);

  } finally {
    manager.close();
  }
}

main().catch(console.error);
```

## Integration with LLM Providers

### OpenAI

```typescript
import OpenAI from 'openai';
import { PromptManager } from '@local-promptops/sdk';

const openai = new OpenAI();
const manager = new PromptManager('.promptops/prompts.db');

const prompt = manager.getPrompt('assistant');
const messages = manager.compile(prompt, { persona: 'helpful assistant' });

const startTime = Date.now();
const response = await openai.chat.completions.create({
  model: 'gpt-4',
  messages: messages as any,
});
const latencyMs = Date.now() - startTime;

manager.logRun({
  promptVersionId: prompt.versionId,
  input: { persona: 'helpful assistant' },
  output: response.choices[0].message.content,
  latencyMs,
  tokensIn: response.usage?.prompt_tokens,
  tokensOut: response.usage?.completion_tokens,
});

manager.close();
```

### Anthropic

```typescript
import Anthropic from '@anthropic-ai/sdk';
import { PromptManager } from '@local-promptops/sdk';

const anthropic = new Anthropic();
const manager = new PromptManager('.promptops/prompts.db');

const prompt = manager.getPrompt('assistant');
const messages = manager.compile(prompt, { task: 'help with code' });

const startTime = Date.now();
const response = await anthropic.messages.create({
  model: 'claude-3-opus-20240229',
  max_tokens: 1024,
  messages: messages as any,
});
const latencyMs = Date.now() - startTime;

manager.logRun({
  promptVersionId: prompt.versionId,
  input: { task: 'help with code' },
  output: response.content[0].text,
  latencyMs,
  tokensIn: response.usage.input_tokens,
  tokensOut: response.usage.output_tokens,
});

manager.close();
```

## Error Handling

```typescript
try {
  const prompt = manager.getPrompt('nonexistent');
} catch (error) {
  console.error('Prompt not found:', error.message);
}

// Compilation errors
try {
  manager.compile(prompt, {}); // Missing required variables
} catch (error) {
  console.error('Compilation error:', error.message);
}
```

## SDK Design

### Read-Only by Design

The SDK is intentionally **read-only** for prompt management:
- **No `setLabel()`**: Labels are managed via CLI or VS Code extension
- **No `createPrompt()`**: Prompts are imported via CLI

This design prevents applications from programmatically changing deployment state at runtime, which could lead to unpredictable infrastructure behavior.

### Label Management Workflow

```bash
# CLI: Label management is a deployment/admin task
npx promptops import greeting.prompt.md --label staging
npx promptops label set greeting production 3 --force
```

```typescript
// SDK: Read prompts, compile, log runs
const prompt = manager.getPrompt('greeting', { label: 'staging' });
const result = manager.compile(prompt, variables);
manager.logRun({ promptVersionId: prompt.versionId, ... });
```

### Default Label

When calling `getPrompt()` without specifying a label, the SDK defaults to `'production'`:

```typescript
// These are equivalent:
manager.getPrompt('greeting');
manager.getPrompt('greeting', { label: 'production' });
```

> **Note:** `'latest'` is auto-updated when new versions are imported, but is NOT the default retrieval label. Use `'production'` for stable deployments.

## License

MIT
