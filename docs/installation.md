# Installation

Complete installation guide for Local PromptOps components.

## CLI Installation

### Global Installation (Recommended)

```bash
# npm
npm install -g @local-promptops/cli

# pnpm
pnpm add -g @local-promptops/cli

# yarn
yarn global add @local-promptops/cli
```

After installation, the `promptops` command is available globally:

```bash
promptops --version
promptops init
promptops prompt list
```

### Local Installation

Install as a dev dependency in your project:

```bash
npm install --save-dev @local-promptops/cli
```

Run via npx or npm scripts:

```bash
# Via npx
npx promptops init

# Via package.json scripts
{
  "scripts": {
    "prompts:import": "promptops prompt import prompts/*.prompt.md"
  }
}
```

### No Installation (npx)

Run directly without installation:

```bash
npx promptops init
npx promptops prompt list
```

---

## TypeScript SDK

### Installation

```bash
# npm
npm install @local-promptops/sdk

# pnpm
pnpm add @local-promptops/sdk

# yarn
yarn add @local-promptops/sdk
```

### Requirements

- Node.js 18+

### Verification

```typescript
import { PromptManager } from '@local-promptops/sdk';

const manager = new PromptManager('.promptops/prompts.db');
console.log('SDK loaded successfully');
manager.close();
```

---

## Python SDK

### Installation

```bash
pip install local-promptops

# With development dependencies
pip install local-promptops[dev]
```

### Requirements

- Python 3.9+ (see `sdk-python/pyproject.toml`)

### Virtual Environment (Recommended)

```bash
# Create virtual environment
python -m venv venv
source venv/bin/activate  # Linux/macOS
venv\Scripts\activate     # Windows

# Install
pip install local-promptops
```

### Verification

```python
from local_promptops import PromptManager

with PromptManager(".promptops/prompts.db") as manager:
    print("SDK loaded successfully")
```

---

## VS Code Extension

### From Marketplace

The extension is not published yet.

### From VSIX (local build)

```bash
# From repo root
pnpm install

# Build the extension
cd packages/extension
pnpm build

# Package as VSIX
npx @vscode/vsce package

# Install
code --install-extension promptops-vscode-0.1.0.vsix
```

### Verification

1. Open a project with `.promptops/prompts.db`
2. The PromptOps view should appear in the Activity Bar
3. Click it to open the Prompts explorer

---

## Development Setup

For contributing to Local PromptOps:

### Prerequisites

- Node.js 18+
- pnpm 8+
- Python 3.9+ (for Python SDK)

### Clone and Install

```bash
git clone https://github.com/your-org/local-promptops.git
cd local-promptops

# Install all dependencies
pnpm install

# Build all packages
pnpm build

# Run tests
pnpm test
```

### Package-Specific Development

```bash
# Core package
cd packages/core
pnpm test
pnpm build

# CLI package
cd packages/cli
pnpm test
pnpm build

# TypeScript SDK
cd sdk-ts
pnpm test
pnpm build

# Python SDK
cd sdk-python
pip install -e ".[dev]"
pytest tests/
```

---

## Troubleshooting

### "Database not found" Error

Ensure you've initialized the database:

```bash
promptops init
```

The database should be at `.promptops/prompts.db` in your project root.

### Permission Errors

Check file permissions:

```bash
ls -la .promptops/
```

### Node.js Version Issues

Check your Node.js version:

```bash
node --version
```

If older than v18, upgrade via:
- nvm (recommended)
- https://nodejs.org/
