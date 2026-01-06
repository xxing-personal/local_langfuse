# @local-promptops/core

Core library for local-promptops providing database layer, prompt compilation, and evaluation scoring.

## Installation

```bash
pnpm add @local-promptops/core
```

## Features

- **SQLite Database Layer**: Connection management, migrations, WAL mode
- **Prompt Queries**: CRUD operations for prompts, versions, and labels
- **Dataset Queries**: Manage evaluation datasets
- **Eval Queries**: Evaluation specs, runs, and results
- **Template Compiler**: Mustache-like syntax with conditionals and loops
- **Eval Scorers**: Built-in scorers (exact match, contains, regex, LLM judge)

## Usage

### Database Connection

```typescript
import { createConnection, runMigrations } from '@local-promptops/core';

// Create connection with WAL mode
const db = createConnection({ dbPath: './prompts.db' });

// Run migrations (idempotent)
runMigrations(db);

// Close when done
db.close();
```

### Prompt Queries

```typescript
import { createConnection, PromptQueries, generateId } from '@local-promptops/core';
import crypto from 'crypto';

const db = createConnection({ dbPath: './prompts.db' });
const queries = new PromptQueries(db);

// Create a prompt
const contentHash = crypto.createHash('sha256').update('Hello {{name}}!').digest('hex');
const { promptId, versionId } = queries.createPrompt({
  name: 'greeting',
  type: 'text',
  description: 'A friendly greeting',
  content: 'Hello {{name}}!',
  contentHash,
});

// Get prompt by name
const prompt = queries.getByName('greeting');

// Get prompt with specific version
const promptV1 = queries.getByNameAndVersion('greeting', 1);

// Get prompt by label
const prodPrompt = queries.getByNameAndLabel('greeting', 'production');

// Create new version
const newContent = 'Hello {{name}}! Welcome to {{place}}.';
const newHash = crypto.createHash('sha256').update(newContent).digest('hex');
const newVersion = queries.createVersion({
  promptId: prompt.id,
  content: newContent,
  contentHash: newHash,
});

// Set label
queries.setLabel(prompt.id, 'production', versionId);

// List all prompts
const allPrompts = queries.list();

// Get labels for a prompt
const labels = queries.getLabels(prompt.id);

db.close();
```

### Template Compilation

```typescript
import { compile, compileChat, extractVariables } from '@local-promptops/core';

// Simple variable substitution
const result = compile('Hello {{name}}!', { name: 'World' });
// => "Hello World!"

// Nested variables
const nested = compile('{{user.profile.name}}', {
  user: { profile: { name: 'Alice' } }
});
// => "Alice"

// Conditionals
const conditional = compile(
  '{{#if premium}}Welcome VIP!{{else}}Welcome!{{/if}}',
  { premium: true }
);
// => "Welcome VIP!"

// Unless (negative conditional)
const unless = compile(
  '{{#unless muted}}🔔 Notifications on{{/unless}}',
  { muted: false }
);
// => "🔔 Notifications on"

// Loops
const loop = compile(
  '{{#each items}}• {{this}}\n{{/each}}',
  { items: ['Apple', 'Banana', 'Cherry'] }
);
// => "• Apple\n• Banana\n• Cherry\n"

// Loop with alias
const aliasLoop = compile(
  '{{#each users as |user|}}{{user.name}} ({{user.email}})\n{{/each}}',
  { users: [{ name: 'Alice', email: 'alice@example.com' }] }
);

// Extract variables from template
const vars = extractVariables('Hello {{name}}, you have {{count}} messages');
// => ['name', 'count']

// Chat message compilation
const messages = compileChat(
  [
    { role: 'system', content: 'You are {{persona}}.' },
    { role: 'user', content: '{{query}}' }
  ],
  { persona: 'a helpful assistant', query: 'What is 2+2?' }
);
// => [
//   { role: 'system', content: 'You are a helpful assistant.' },
//   { role: 'user', content: 'What is 2+2?' }
// ]

// Strict mode (default) - throws on missing variables
try {
  compile('Hello {{name}}!', {});
} catch (e) {
  console.error(e.message); // "Variable 'name' not found"
}

// Non-strict mode - leaves missing variables as-is
const nonStrict = compile('Hello {{name}}!', {}, { strict: false });
// => "Hello {{name}}!"
```

### Prompt File Parsing

```typescript
import { parsePromptFile, serializePromptFile } from '@local-promptops/core';

// Parse a .prompt.md file
const parsed = parsePromptFile(`---
name: greeting
type: text
description: A greeting prompt
config:
  temperature: 0.7
---
Hello {{name}}!
`);
// => {
//   config: { name: 'greeting', type: 'text', description: '...', config: {...} },
//   content: 'Hello {{name}}!'
// }

// Serialize back to file format
const serialized = serializePromptFile(
  { name: 'greeting', type: 'text', description: 'A greeting' },
  'Hello {{name}}!'
);
// => "---\nname: greeting\ntype: text\ndescription: A greeting\n---\nHello {{name}}!"
```

### Evaluation Scorers

```typescript
import { runScorer, runScorers, aggregateScores } from '@local-promptops/core';

// Exact match
const exactResult = runScorer(
  { type: 'exact_match', field: 'output', expectedField: 'expected' },
  { output: 'hello', expected: 'hello' }
);
// => { passed: true, score: 1.0 }

// Contains
const containsResult = runScorer(
  { type: 'contains', field: 'output', value: 'world', threshold: 1.0 },
  { output: 'hello world' }
);
// => { passed: true, score: 1.0 }

// Regex
const regexResult = runScorer(
  { type: 'regex', field: 'output', pattern: '^\\d{3}-\\d{4}$' },
  { output: '555-1234' }
);
// => { passed: true, score: 1.0 }

// Run multiple scorers
const results = runScorers(
  [
    { type: 'contains', field: 'output', value: 'Hello' },
    { type: 'exact_match', field: 'output', expectedField: 'expected' }
  ],
  { output: 'Hello World', expected: 'Hello World' }
);
// => [{ passed: true, score: 1.0 }, { passed: true, score: 1.0 }]

// Aggregate scores
const summary = aggregateScores([
  { name: 'contains', results: [{ passed: true, score: 1 }, { passed: false, score: 0 }] },
  { name: 'exact', results: [{ passed: true, score: 1 }, { passed: true, score: 1 }] }
]);
// => {
//   contains: { mean: 0.5, passRate: 0.5, total: 2 },
//   exact: { mean: 1.0, passRate: 1.0, total: 2 }
// }
```

### Dataset Queries

```typescript
import { createConnection, DatasetQueries } from '@local-promptops/core';

const db = createConnection({ dbPath: './prompts.db' });
const queries = new DatasetQueries(db);

// Create dataset
const datasetId = queries.createDataset({
  name: 'test-cases',
  description: 'Test cases for greeting prompt'
});

// Add rows
queries.addRow(datasetId, { name: 'Alice', expected: 'Hello Alice!' });
queries.addRow(datasetId, { name: 'Bob', expected: 'Hello Bob!' });

// Get dataset with rows
const dataset = queries.getWithRows(datasetId);

// List all datasets
const datasets = queries.list();

db.close();
```

### Eval Queries

```typescript
import { createConnection, EvalQueries } from '@local-promptops/core';

const db = createConnection({ dbPath: './prompts.db' });
const queries = new EvalQueries(db);

// Create eval spec
const specId = queries.createSpec({
  name: 'greeting-eval',
  promptId: 'prompt-123',
  datasetId: 'dataset-456',
  configJson: JSON.stringify({
    scorers: [{ type: 'exact_match', field: 'output', expectedField: 'expected' }]
  })
});

// Create eval run
const runId = queries.createRun({
  specId,
  promptVersionId: 'version-789'
});

// Add result for a row
queries.createItemResult({
  runId,
  rowIndex: 0,
  inputJson: JSON.stringify({ name: 'Alice' }),
  outputJson: JSON.stringify('Hello Alice!'),
  scoresJson: JSON.stringify([{ passed: true, score: 1.0 }]),
  latencyMs: 150
});

// Complete the run
queries.updateRunStatus(runId, 'done', { totalRows: 1, passRate: 1.0 });

// Get run with results
const run = queries.getRunWithResults(runId);

db.close();
```

## API Reference

### Database

| Export | Description |
|--------|-------------|
| `createConnection(options)` | Create SQLite connection with WAL mode |
| `runMigrations(db)` | Run pending migrations |
| `generateId()` | Generate 16-char hex ID |

### Query Classes

| Class | Description |
|-------|-------------|
| `PromptQueries` | CRUD for prompts, versions, labels |
| `DatasetQueries` | CRUD for datasets and rows |
| `EvalQueries` | CRUD for eval specs, runs, results |

### Compilation

| Export | Description |
|--------|-------------|
| `compile(template, vars, options)` | Compile text template |
| `compileChat(messages, vars, options)` | Compile chat messages |
| `extractVariables(template)` | Extract variable names |
| `extractChatVariables(messages)` | Extract variables from chat |
| `validateVariables(template, vars)` | Validate all variables provided |

### Parsing

| Export | Description |
|--------|-------------|
| `parsePromptFile(content)` | Parse .prompt.md file |
| `serializePromptFile(config, content)` | Serialize to .prompt.md |
| `parseEvalSpec(content)` | Parse eval YAML |
| `serializeEvalSpec(spec)` | Serialize eval to YAML |
| `isValidPromptName(name)` | Validate prompt name format |

### Scoring

| Export | Description |
|--------|-------------|
| `runScorer(config, data)` | Run single scorer |
| `runScorers(configs, data)` | Run multiple scorers |
| `aggregateScores(results)` | Calculate summary stats |
| `getNestedValue(obj, path)` | Get nested property value |

## Types

```typescript
// Prompt types
interface Prompt {
  id: string;
  name: string;
  type: 'text' | 'chat';
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

interface PromptVersion {
  id: string;
  promptId: string;
  versionInt: number;
  content: string;
  configJson: string | null;
  format: 'md' | 'json' | null;
  contentHash: string;
  createdAt: string;
  createdBy: string | null;
}

interface PromptLabel {
  promptId: string;
  label: string;
  promptVersionId: string;
  updatedAt: string;
  updatedBy: string | null;
}

// Message type for chat prompts
interface Message {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

// Scorer configs
type ScorerConfig =
  | ExactMatchScorer
  | ContainsScorer
  | RegexScorer
  | LlmJudgeScorer
  | CustomScorer;

interface ScorerResult {
  passed: boolean;
  score: number;
  reason?: string;
}
```

## License

MIT
