# PromptOps for VS Code

Visual Studio Code extension for local-first prompt management, evaluation, and observability.

## Features

- **Prompts Explorer**: Browse, create, and edit prompts with version history
- **Datasets View**: Manage evaluation datasets
- **Evaluations View**: Create and run evaluations, view results
- **Runs View**: Monitor application runs and observability data
- **Virtual File System**: Edit prompts directly via `promptdb:` URIs
- **Syntax Highlighting**: Template variable highlighting in `.prompt.md` files
- **Version Comparison**: Diff between prompt versions
- **Status Bar**: Database connection status

## Installation

### From VSIX

```bash
# Build the extension
cd packages/extension
pnpm build

# Package as VSIX
npx @vscode/vsce package

# Install
code --install-extension promptops-vscode-0.1.0.vsix
```

### From Marketplace

*(Coming soon)*

## Getting Started

1. **Initialize Database**: Open a folder and run `PromptOps: Initialize Database` from the Command Palette (`Cmd+Shift+P`)

2. **Import Prompts**: Right-click in the Prompts view or use `PromptOps: Import Prompt`

3. **Edit Prompts**: Click on any prompt version to open it in the editor

4. **Manage Labels**: Right-click on a version to set labels like `production` or `staging`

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
- **Import**: Load from JSON/CSV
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
- **Run**: Execute evaluation
- **View Results**: See detailed results with pass/fail per row

### Runs View

Monitor application runs:

```
📁 Runs (last 24h)
├── 🟢 abc123 - greeting - 150ms
├── 🟢 def456 - assistant - 230ms
└── 🔴 ghi789 - greeting - error
```

**Actions:**
- **View**: See full run details (input, output, metrics)
- **Replay**: Re-run with same input

## Commands

Access via Command Palette (`Cmd+Shift+P`):

| Command | Description |
|---------|-------------|
| `PromptOps: Initialize Database` | Create `.promptops/prompts.db` |
| `PromptOps: Refresh All Views` | Reload all data from database |
| `PromptOps: Create Prompt` | Create a new prompt |
| `PromptOps: Import Prompt` | Import from `.prompt.md` file |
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

## Syntax Highlighting

Template variables are highlighted in `.prompt.md` files:

- `{{variable}}` - Variables
- `{{#if condition}}...{{/if}}` - Conditionals
- `{{#each items}}...{{/each}}` - Loops

## Editor Features

### Decorations

- Template variables are highlighted with a distinct color
- Missing variables show warnings

### CodeLens

Above each prompt, you'll see:

- **Variables**: List of variables used
- **Version**: Current version number
- **Labels**: Active labels

## Configuration

In VS Code settings (`settings.json`):

```json
{
  "promptops.databasePath": ".promptops/prompts.db",
  "promptops.autoRefresh": true,
  "promptops.showStatusBar": true
}
```

| Setting | Description | Default |
|---------|-------------|---------|
| `promptops.databasePath` | Path to SQLite database | `.promptops/prompts.db` |
| `promptops.autoRefresh` | Auto-refresh views on file changes | `true` |
| `promptops.showStatusBar` | Show connection status in status bar | `true` |

## Status Bar

The status bar shows:

- **Connected**: `$(database) PromptOps: 5 prompts`
- **Disconnected**: `$(database) PromptOps: Not connected`
- **Error**: `$(error) PromptOps: Connection error`

Click to reconnect or view database stats.

## Activation

The extension activates when:

- A workspace contains `.promptops/prompts.db`
- You open a `promptdb:` URI
- You run any PromptOps command

## Requirements

- VS Code 1.85.0 or later
- Node.js 18+ (for extension host)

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
npx @vscode/vsce package
```

### Project Structure

```
packages/extension/
├── src/
│   ├── extension.ts           # Entry point
│   ├── services/
│   │   └── database.ts        # Database service
│   ├── views/
│   │   ├── prompts.ts         # Prompts tree view
│   │   ├── datasets.ts        # Datasets tree view
│   │   ├── evals.ts           # Evaluations tree view
│   │   └── runs.ts            # Runs tree view
│   ├── filesystem/
│   │   └── provider.ts        # Virtual file system
│   ├── editor/
│   │   ├── decorations.ts     # Editor decorations
│   │   └── codelens.ts        # CodeLens provider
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
