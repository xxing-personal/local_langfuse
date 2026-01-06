# Local PromptOps

**Local-first, SQLite-backed Prompt Management + Evaluation + Observability**

A complete toolkit for managing LLM prompts with version control, A/B testing via labels, evaluation pipelines, and run observability - all stored locally in SQLite.

## Features

- **Prompt Versioning**: Track every change to your prompts with automatic versioning
- **Label-Based Deployment**: Use labels (`production`, `staging`, etc.) to control which version is served
- **Template Compilation**: Mustache-like syntax with variables, conditionals, and loops
- **Evaluation Pipelines**: Define eval specs with multiple scorers (exact match, contains, regex, LLM judge)
- **Run Observability**: Log every LLM call with latency, tokens, cost, and custom metadata
- **Multi-Language SDKs**: TypeScript and Python SDKs with identical APIs
- **VS Code Extension**: Visual interface for prompt management
- **CLI**: Full-featured command-line interface

## Architecture

```
local-promptops/
├── packages/
│   ├── core/          # SQLite schema, queries, compilers, scorers
│   ├── cli/           # Command-line interface
│   └── extension/     # VS Code extension
├── sdk-ts/            # TypeScript SDK
└── sdk-python/        # Python SDK
```

## Quick Start

### Installation

```bash
# Clone and install
git clone https://github.com/your-org/local-promptops.git
cd local-promptops
pnpm install
pnpm build

# Link CLI globally
cd packages/cli && pnpm link --global
```

### Initialize a Project

```bash
mkdir my-project && cd my-project
promptops init
```

This creates a `.promptops/prompts.db` SQLite database.

### Create a Prompt

Create a file `greeting.prompt.md`:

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

{{#each interests as |interest|}}
I see you like {{interest}}.
{{/each}}
```

Import it:

```bash
promptops prompt import greeting.prompt.md
promptops label set greeting production 1
```

### Use in Your Application

**TypeScript:**

```typescript
import { PromptManager, createConnection } from '@local-promptops/sdk';

const db = createConnection({ dbPath: '.promptops/prompts.db' });
const manager = new PromptManager(db);

const prompt = manager.getPrompt('greeting');
const result = manager.compile(prompt, {
  name: 'Alice',
  location: 'Paris',
  interests: ['coding', 'AI'],
});

console.log(result);
// Hello Alice!
// Welcome to Paris.
// I see you like coding.
// I see you like AI.

// Log the run for observability
manager.logRun({
  promptVersionId: prompt.versionId,
  input: { name: 'Alice' },
  output: result,
  labelUsed: 'production',
  latencyMs: 150,
  tokensIn: 50,
  tokensOut: 25,
  costUsd: 0.001,
});

db.close();
```

**Python:**

```python
from local_promptops import PromptManager, RunParams

with PromptManager(".promptops/prompts.db") as manager:
    prompt = manager.get_prompt("greeting")
    result = manager.compile(prompt, {
        "name": "Alice",
        "location": "Paris",
        "interests": ["coding", "AI"],
    })

    print(result)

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
| Conditional | `{{#if cond}}...{{/if}}` | `{{#if premium}}Welcome, VIP!{{/if}}` |
| Else | `{{#if cond}}...{{else}}...{{/if}}` | `{{#if logged_in}}Hi{{else}}Please log in{{/if}}` |
| Unless | `{{#unless cond}}...{{/unless}}` | `{{#unless muted}}🔔{{/unless}}` |
| Loop | `{{#each items}}...{{/each}}` | `{{#each tags}}#{{this}} {{/each}}` |
| Loop Alias | `{{#each items as \|item\|}}` | `{{#each users as \|u\|}}{{u.name}}{{/each}}` |

## Evaluations

Create an eval spec `my-eval.yaml`:

```yaml
name: greeting-eval
description: Test the greeting prompt
prompt: greeting
label: production
dataset: test-greetings
scorers:
  - type: contains
    field: output
    value: "Hello"
    threshold: 1.0
  - type: exact_match
    field: output
    expected_field: expected_output
```

Run it:

```bash
promptops eval run my-eval.yaml
```

### Supported Scorers

- **exact_match**: Exact string comparison
- **contains**: Substring matching
- **regex**: Regular expression matching
- **llm_judge**: LLM-based evaluation (configurable model)
- **custom**: JavaScript function for custom logic

## CLI Reference

```bash
# Initialize
promptops init [--force]

# Prompts
promptops prompt list [--format table|json|names]
promptops prompt import <file> [--label <label>]
promptops prompt export <name> [--output <file>] [--version <n>]

# Labels
promptops label list [prompt]
promptops label set <prompt> <label> <version> [--force]
promptops label remove <prompt> <label> [--force]

# Evaluations
promptops eval run <spec.yaml> [--dry-run] [--concurrency <n>]
promptops eval list
promptops eval results <run-id>

# Database
promptops db stats
promptops db doctor [--vacuum]

# Global options
--db <path>      Database path (default: .promptops/prompts.db)
--verbose        Verbose output
```

## Packages

| Package | Description | Documentation |
|---------|-------------|---------------|
| `@local-promptops/core` | Database layer, queries, compilers | [README](packages/core/README.md) |
| `@local-promptops/cli` | Command-line interface | [README](packages/cli/README.md) |
| `@local-promptops/extension` | VS Code extension | [README](packages/extension/README.md) |
| `@local-promptops/sdk` | TypeScript SDK | [README](sdk-ts/README.md) |
| `local-promptops` | Python SDK | [README](sdk-python/README.md) |

## Development

### Prerequisites

- Node.js 18+
- pnpm 8+
- Python 3.11+ (for Python SDK)

### Build

```bash
pnpm install
pnpm build
```

### Test

```bash
# All TypeScript tests
pnpm test

# Python SDK tests
cd sdk-python
python3.11 -m pytest tests/ -v
```

### Project Structure

```
local-promptops/
├── packages/
│   ├── core/                    # Core library
│   │   ├── src/
│   │   │   ├── db/              # Database connection, migrations, queries
│   │   │   ├── prompt/          # Parser, compiler, types
│   │   │   └── eval/            # Eval parser, scorers
│   │   └── migrations/          # SQL migration files
│   ├── cli/                     # CLI tool
│   │   └── src/commands/        # Command implementations
│   └── extension/               # VS Code extension
│       └── src/
│           ├── views/           # Tree data providers
│           ├── filesystem/      # Virtual file system
│           └── commands/        # Command handlers
├── sdk-ts/                      # TypeScript SDK
│   └── src/
│       └── manager.ts           # PromptManager class
└── sdk-python/                  # Python SDK
    └── src/local_promptops/
        ├── manager.py           # PromptManager class
        └── compiler.py          # Template compiler
```

## Database Schema

The SQLite database contains:

- **prompts**: Prompt metadata (name, type, description)
- **prompt_versions**: Versioned content with hashes
- **prompt_labels**: Label -> version mappings
- **datasets**: Evaluation datasets
- **dataset_rows**: Individual test cases
- **eval_specs**: Evaluation configurations
- **eval_runs**: Evaluation execution records
- **eval_item_results**: Per-row evaluation results
- **runs**: Application run logs for observability

## License

MIT

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Run tests: `pnpm test`
5. Submit a pull request
