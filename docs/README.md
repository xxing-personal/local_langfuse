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
- [TypeScript SDK](./sdk-typescript.md) - TypeScript/JavaScript integration
- [Python SDK](./sdk-python.md) - Python integration

### Reference
- [Database Schema](./database-schema.md) - SQLite table structures
- [Architecture](./architecture.md) - System design and components
- [Codebase Map](./codebase-map.md) - Repo layout and entry points
- [Configuration](./configuration.md) - Settings and customization

### Integration
- [VS Code Extension](./vscode-extension.md) - IDE integration guide
- [LLM Provider Examples](./llm-providers.md) - OpenAI and Anthropic
- [Runs and Observability](./runs-observability.md) - JSONL ingestion and run tooling

---

## What is Local PromptOps?

Local PromptOps is a local-first toolkit for:

- Prompt versioning with immutable versions and movable labels
- Template compilation with variables, conditionals, and loops
- Evaluation runs from the CLI (sync compile-only or async LLM-backed)
- Observability logging via SDKs (runs, latency, tokens, cost)
- VS Code extension for browsing and editing prompts in a virtual file system

All data is stored locally in SQLite. No cloud services are required for prompt management.

## Quick Example

```bash
# Initialize database
promptops init

# Import a prompt
promptops prompt import greeting.prompt.md

# Promote to production (protected label)
promptops label set greeting production 1 --force
```

```typescript
// Use in your application
import { PromptManager } from '@local-promptops/sdk';

const manager = new PromptManager('.promptops/prompts.db');
const prompt = manager.getPrompt('greeting');
const message = manager.compile(prompt, { name: 'Alice' });
// "Hello Alice!"
```

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                     Your Application                         │
├─────────────────────────────────────────────────────────────┤
│   TypeScript SDK          │         Python SDK              │
│   @local-promptops/sdk    │         local-promptops         │
├─────────────────────────────────────────────────────────────┤
│                    SQLite Database                           │
│                  .promptops/prompts.db                       │
├─────────────────────────────────────────────────────────────┤
│   CLI                     │         VS Code Extension       │
│   @local-promptops/cli    │         promptops-vscode        │
└─────────────────────────────────────────────────────────────┘
```

## Key Design Principles

### 1. Local-First
All data lives in your repository. No cloud sync, no vendor lock-in.

### 2. Immutable Versions
Once created, prompt versions never change. This ensures reproducibility and auditability.

### 3. Label-Based Deployment
Labels are movable pointers to versions. Move `production` from v1 to v2 without changing application code.

### 4. Read-Only SDKs
SDKs can read prompts and log runs. Label management is done via CLI or VS Code.

### 5. Observable by Default
Every LLM call can be logged with full context for debugging and cost tracking.

## Notes on Current Scope

- The CLI is the source of truth for evaluations. The VS Code extension runs evals by invoking the CLI in a terminal.
- Run replay and prompt preview commands exist in the extension but are currently stubs.

## Next Steps

1. [Quick Start Guide](./getting-started.md) - Set up your first prompt
2. [Core Concepts](./concepts.md) - Understand versioning and labels
3. [CLI Reference](./cli-reference.md) - Full command documentation
