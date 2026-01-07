# PromptOps for VS Code

Visual Studio Code extension for local-first prompt management, evaluation, and observability.

## Features

- **Prompts Explorer**: Browse, create, and edit prompts with version history
- **Datasets View**: Manage evaluation datasets
- **Evaluations View**: Create and run evaluations, view results
- **Runs View**: Monitor application runs and observability data
- **Prompt Playground**: Test prompts with LLM (via Python backend)
- **Virtual File System**: Edit prompts directly via `promptdb:` URIs
- **Multi-Format Support**: Import prompts from `.prompt.md` or `.yaml` files
- **Version Diffing**: Compare file changes against database versions
- **Syntax Highlighting**: Template variable highlighting in `.prompt.md` files
- **Version Comparison**: Diff between prompt versions
- **Status Bar**: Database connection status

## Architecture

The extension uses a hybrid architecture:
- **Read operations**: Direct SQLite access via `better-sqlite3` (fast)
- **LLM operations**: Routes through Python backend for consistent Google Vertex AI integration

```
┌─────────────────────────────────────────────┐
│           VS Code Extension                  │
├─────────────────────────────────────────────┤
│  Reads (fast)      │  LLM (consistent)      │
│  ───────────────   │  ──────────────────    │
│  SQLite direct     │  Python backend        │
│  TypeScript utils  │  Google Vertex AI      │
└─────────────────────────────────────────────┘
```

## Installation

### From VSIX

```bash
# Build the extension
cd packages/extension
pnpm install
pnpm build

# Package as VSIX
pnpm package

# Install
code --install-extension promptops-vscode-*.vsix
```

### From Marketplace

*(Coming soon)*

## Getting Started

### 1. Start Python Backend

The extension requires the Python backend for LLM operations:

```bash
cd packages/cli
source .venv/bin/activate
promptops serve
```

### 2. Initialize Database

Open a folder and run `PromptOps: Initialize Database` from the Command Palette (`Cmd+Shift+P`)

### 3. Import Prompts

Right-click in the Prompts view or use `PromptOps: Import Prompt`

### 4. Use Playground

Open a `.prompt.md` file and use the Prompt Playground to test with LLM

## Views

### Prompts Explorer

Hierarchical view of all prompts:

```
📁 Prompts
├── 📄 greeting
│   ├── 🏷️ production → v1
│   ├── 🏷️ staging → v2
│   ├── v2 (latest)
│   └── v1
└── 📄 assistant
    ├── 🏷️ production → v1
    └── v1
```

**Actions:**
- **Open**: Click to edit in virtual file system
- **Set Label**: Assign labels to versions
- **Compare**: Diff between versions
- **Export**: Save to `.prompt.md` file

### Datasets View

Manage evaluation datasets:

```
📁 Datasets
├── 📊 test-greetings (100 rows)
└── 📊 edge-cases (25 rows)
```

**Actions:**
- **Preview**: View dataset rows
- **Import**: Load from JSONL
- **Export**: Save to file

### Evaluations View

Create and run evaluations:

```
📁 Evaluations
├── 🧪 greeting-eval
│   ├── ✅ Run #5 - 100% pass
│   ├── ⚠️ Run #4 - 95% pass
│   └── ❌ Run #3 - failed
└── 🧪 assistant-eval
    └── ✅ Run #1 - 98% pass
```

**Actions:**
- **Run**: Execute evaluation (uses Python backend)
- **View Results**: See detailed results with pass/fail per row

### Runs View

Monitor application runs:

```
📁 Runs (last 24h)
├── 🟢 abc123 - greeting - 150ms
├── 🟢 def456 - assistant - 230ms
└── 🔴 ghi789 - greeting - error
```

## Commands

Access via Command Palette (`Cmd+Shift+P`):

| Command | Description |
|---------|-------------|
| `PromptOps: Initialize Database` | Create `.promptops/prompts.db` |
| `PromptOps: Refresh All Views` | Reload all data from database |
| `PromptOps: Create Prompt` | Create a new prompt |
| `PromptOps: Import Prompt` | Import from `.prompt.md` or `.yaml` file |
| `PromptOps: Add Prompt from File` | Add with version message (like git commit) |
| `PromptOps: Diff Prompt File vs Database` | Compare file against latest DB version |
| `PromptOps: Export Prompt` | Export to `.prompt.md` file |
| `PromptOps: Compare Versions` | Diff two versions |
| `PromptOps: Set Label` | Assign label to version |
| `PromptOps: Remove Label` | Remove label from prompt |
| `PromptOps: Import Dataset` | Import dataset from file |
| `PromptOps: Export Dataset` | Export dataset to file |
| `PromptOps: Create Evaluation` | Create new eval spec |
| `PromptOps: Run Evaluation` | Execute an evaluation |
| `PromptOps: View Results` | Show evaluation results |
| `PromptOps: Quick Switch Prompt` | Fuzzy search prompts |

## Keyboard Shortcuts

| Shortcut | Command |
|----------|---------|
| `Cmd+Shift+P` | Quick Switch Prompt (when in prompt file) |
| `Cmd+Shift+D` | Compare Versions |

## Virtual File System

The extension provides a `promptdb:` file system for editing prompts directly from the database:

```
promptdb:/greeting/v1.prompt.md
promptdb:/assistant/v2.prompt.md
```

Changes are automatically saved back to the database when you save the file.

## Prompt Playground

The Playground allows you to test prompts with LLM:

1. Open a `.prompt.md` file
2. Right-click and select "Open with Prompt Playground"
3. Fill in variables
4. Click "Run" to send to LLM

**Note**: Requires Python backend (`promptops serve`) to be running.

## Syntax Highlighting

Template variables are highlighted in `.prompt.md` files:

- `{{variable}}` - Variables
- `{{#if condition}}...{{/if}}` - Conditionals
- `{{#each items}}...{{/each}}` - Loops

## Configuration

In VS Code settings (`settings.json`):

```json
{
  "promptops.databasePath": ".promptops/prompts.db",
  "promptops.autoRefresh": true,
  "promptops.protectedLabels": ["production", "staging"],
  "promptops.showVariableDecorations": true,
  "promptops.enableCodeLens": true
}
```

| Setting | Description | Default |
|---------|-------------|---------|
| `promptops.databasePath` | Path to SQLite database | `.promptops/prompts.db` |
| `promptops.autoRefresh` | Auto-refresh views on file changes | `true` |
| `promptops.protectedLabels` | Labels requiring confirmation | `["production", "staging"]` |
| `promptops.showVariableDecorations` | Show inline variable decorations | `true` |
| `promptops.enableCodeLens` | Show CodeLens above prompts | `true` |

## Python Backend Integration

The extension communicates with the Python backend via HTTP:

| Endpoint | Purpose |
|----------|---------|
| `GET /health` | Check if backend is running |
| `GET /info` | Get available models |
| `POST /llm/compile-and-chat` | Compile prompt + call LLM |
| `POST /prompts/import` | Import prompt file |

Start the backend:

```bash
cd packages/cli
source .venv/bin/activate
promptops serve --port 8000
```

## Requirements

- VS Code 1.85.0 or later
- Node.js 18+ (for extension host)
- Python backend running (`promptops serve`)

## Development

```bash
# Install dependencies
cd packages/extension
pnpm install

# Build
pnpm build

# Watch mode
pnpm watch

# Package
pnpm package
```

### Project Structure

```
packages/extension/
├── src/
│   ├── extension.ts           # Entry point
│   ├── services/
│   │   ├── database.ts        # SQLite service
│   │   └── pythonBridge.ts    # Python backend client
│   ├── views/
│   │   ├── prompts.ts         # Prompts tree view
│   │   ├── datasets.ts        # Datasets tree view
│   │   ├── evals.ts           # Evaluations tree view
│   │   └── runs.ts            # Runs tree view
│   ├── filesystem/
│   │   └── provider.ts        # Virtual file system
│   ├── editor/
│   │   ├── decorations.ts     # Editor decorations
│   │   ├── codelens.ts        # CodeLens provider
│   │   └── playground.ts      # Prompt playground
│   ├── utils/
│   │   ├── prompt.ts          # Prompt parsing
│   │   ├── jsonl.ts           # JSONL parsing
│   │   └── llm.ts             # LLM provider (fallback)
│   ├── commands/
│   │   └── index.ts           # Command handlers
│   └── statusbar/
│       └── manager.ts         # Status bar manager
├── syntaxes/
│   └── prompt.tmLanguage.json # Syntax highlighting
└── package.json               # Extension manifest
```

## License

MIT
