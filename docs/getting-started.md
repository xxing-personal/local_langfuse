# Quick Start Guide

Get up and running with Local PromptOps in minutes.

## Prerequisites

- Node.js 18+
- npm, pnpm, or yarn

## Step 1: Initialize Your Project

```bash
# Create a new directory or use existing project
mkdir my-llm-app && cd my-llm-app

# Initialize the database
promptops init
```

This creates `.promptops/prompts.db`, a SQLite database that stores prompts, versions, labels, datasets, and runs.

## Step 2: Create Your First Prompt

Create a file called `greeting.prompt.md`:

```markdown
---
name: greeting
type: text
description: A friendly greeting prompt
---

Hello {{name}}! Welcome to {{company}}.

{{#if premium}}
As a premium member, you have access to exclusive features.
{{else}}
Consider upgrading to premium for more features!
{{/if}}
```

## Step 3: Import the Prompt

```bash
promptops prompt import greeting.prompt.md
```

This creates version 1 and sets the `latest` label automatically.

## Step 4: Set a Production Label

By default, SDKs read from the `production` label. The label is protected, so use `--force`:

```bash
promptops label set greeting production 1 --force
```

## Step 5: Use in Your Application

### TypeScript

```bash
npm install @local-promptops/sdk
```

```typescript
import { PromptManager } from '@local-promptops/sdk';

const manager = new PromptManager('.promptops/prompts.db');

// Get the prompt (defaults to 'production' label)
const prompt = manager.getPrompt('greeting');

// Compile with variables
const message = manager.compile(prompt, {
  name: 'Alice',
  company: 'Acme Inc',
  premium: true,
});

console.log(message);

manager.close();
```

### Python

```bash
pip install local-promptops
```

```python
from local_promptops import PromptManager

with PromptManager(".promptops/prompts.db") as manager:
    prompt = manager.get_prompt("greeting")
    message = manager.compile(prompt, {
        "name": "Alice",
        "company": "Acme Inc",
        "premium": True,
    })
    print(message)
```

## Step 6: Log Runs for Observability

```typescript
import { PromptManager } from '@local-promptops/sdk';

const manager = new PromptManager('.promptops/prompts.db');
const prompt = manager.getPrompt('greeting');
const compiled = manager.compile(prompt, { name: 'Bob', company: 'Acme' });

const startTime = Date.now();
const response = await callLLM(compiled as string);
const latencyMs = Date.now() - startTime;

manager.logRun({
  promptVersionId: prompt.versionId,
  input: { name: 'Bob', company: 'Acme' },
  output: response,
  labelUsed: 'production',
  latencyMs,
});

manager.close();
```

## Next Steps

- [Core Concepts](./concepts.md) - Understand versions, labels, and the data model
- [CLI Reference](./cli-reference.md) - Full command documentation
- [Template Syntax](./template-syntax.md) - Variables, conditionals, and loops
- [Evaluation Guide](./evaluation.md) - Test your prompts systematically
