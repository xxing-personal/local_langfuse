# VS Code Extension

Visual editor integration for prompt management, datasets, evaluations, and run observability.

## Installation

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
code --install-extension promptops-vscode-0.1.6.vsix
```

## Activation

The extension activates when:
- You run a `PromptOps:*` command
- A `.promptops/prompts.db` file exists in the workspace
- You open a `promptdb:` virtual file

## Features

### Prompts

- Browse prompts, labels, and versions
- Create and import prompts (`text`, `chat`, `realtime`, `image`)
- Edit prompts in the `promptdb:` virtual file system
- Specialized editors for Realtime (voice/audio) and Image prompts
- Compare two versions with a diff viewer
- Archive/unarchive versions (stored in `settings.archived_versions`)

### Datasets

- Create empty datasets (blob storage)
- Import datasets from JSONL files
- Preview datasets in a webview with **inline media support**:
  - Audio players for `.wav`/`.mp3` files
  - Image thumbnails for `.png`/`.jpg` files
  - Drag-and-drop file attachment in the row editor
- Export and delete datasets
- Auto-discover `.jsonl` files and import as blob datasets
- **Generate Rows**: Use an LLM to generate synthetic dataset rows based on a prompt and user instructions.

#### Dataset Discovery Behavior

When the extension discovers `.jsonl` files in your workspace, it creates a **snapshot copy** in the database (blob storage). This means:

- The dataset is immediately available for evaluations
- Changes to the original `.jsonl` file are **not** automatically synced
- To update the dataset, delete it in the Datasets view and let discovery re-import

This design ensures:
1. **Reproducibility**: Evaluations use a stable snapshot, not a changing file
2. **Availability**: Datasets remain available even if files are moved or deleted
3. **Performance**: Database queries are fast (no file I/O during evaluation)

**Tip:** For datasets you actively edit, use `promptops dataset import --path` from the CLI, which stores file references instead of blob copies and will reflect file changes.

### Evaluations

- Create, edit, and import eval specs
- Support for `realtime` (audio) and `image` runners
- Run evaluations by invoking the CLI in a terminal
- View results in a webview with **rich artifact display**:
  - Playback output audio (and transcripts)
  - View generated images
  - Open artifacts in system explorer
- Compare runs and delete run records

### Runs

- Browse logged runs from the `runs` table
- View run details
- Import runs from JSONL and create datasets from selected runs

### Status Bar

- Shows database connection status

### Webviews

- Dashboard view
- Eval results and run comparison
- Dataset viewer
- Eval spec editor
- Prompt playground (requires `promptops.openaiApiKey`)

## Commands

Access via Command Palette (`Cmd+Shift+P` / `Ctrl+Shift+P`):

| Command | Description | Status |
|---------|-------------|--------|
| `PromptOps: Initialize Database` | Create new database | Implemented |
| `PromptOps: Refresh All Views` | Reload data from DB | Implemented |
| `PromptOps: Create Prompt` | Create a new prompt | Implemented |
| `PromptOps: Import Prompt` | Import from file | Implemented |
| `PromptOps: Export Prompt` | Export to file | Implemented |
| `PromptOps: Open Prompt` | Open latest prompt | Implemented |
| `PromptOps: Compare Versions` | Diff two versions | Implemented |
| `PromptOps: Set Label` | Assign label to version | Implemented |
| `PromptOps: Remove Label` | Remove label from prompt | Implemented |
| `PromptOps: Archive Version` | Archive a version | Implemented |
| `PromptOps: Restore Version` | Unarchive a version | Implemented |
| `PromptOps: Create Dataset` | Create empty dataset | Implemented |
| `PromptOps: Import Dataset` | Import dataset from file | Implemented |
| `PromptOps: Export Dataset` | Export dataset to file | Implemented |
| `PromptOps: Preview Dataset` | Preview dataset rows | Implemented |
| `PromptOps: Delete Dataset` | Delete dataset | Implemented |
| `PromptOps: Create Evaluation` | Create eval spec | Implemented |
| `PromptOps: Edit Evaluation` | Edit eval spec | Implemented |
| `PromptOps: Import Evaluation` | Import eval spec | Implemented |
| `PromptOps: Run Evaluation` | Run evaluation (CLI) | Implemented |
| `PromptOps: View Results` | View eval results | Implemented |
| `PromptOps: Compare Runs` | Compare eval runs | Implemented |
| `PromptOps: Delete Run` | Delete eval run | Implemented |
| `PromptOps: View Run` | View a run | Implemented |
| `PromptOps: Replay Run` | Replay a run | Placeholder |
| `PromptOps: Quick Switch Prompt` | Fuzzy search prompts | Implemented |
| `PromptOps: Import Runs from File` | Load run JSONL into Run Import view | Implemented |
| `PromptOps: Import Selected Runs` | Import selected rows | Implemented |
| `PromptOps: Select All Ready` | Select ready rows | Implemented |
| `PromptOps: Deselect All` | Clear selection | Implemented |
| `PromptOps: Clear Import View` | Clear Run Import view | Implemented |
| `PromptOps: Create Dataset from Runs` | Create dataset from selected runs | Implemented |
| `PromptOps: Open Dashboard` | Open dashboard webview | Implemented |

## Settings

```json
{
  "promptops.databasePath": ".promptops/prompts.db",
  "promptops.protectedLabels": ["production", "staging"],
  "promptops.autoRefresh": true,
  "promptops.openaiApiKey": "",
  "promptops.showVariableDecorations": true,
  "promptops.enableCodeLens": true
}
```

## Virtual File System

The extension provides a `promptdb:` file system:

```
promptdb:/prompts/greeting/latest.prompt.md
promptdb:/prompts/greeting/v2.prompt.md
promptdb:/prompts/greeting/production.prompt.md
promptdb:/datasets/greeting-inputs.jsonl
promptdb:/evals/greeting-eval.eval.yaml
```

Notes:
- Saving a prompt file creates a new version.
- Dataset and eval spec files are read-only after creation.
- Dataset files are served from the DB (blob or path storage).

## Limitations

- Prompt creation UI supports `text` and `chat` types only.
- `Run Replay` and `Prompt Preview` commands are placeholders.
- Eval execution uses the CLI; the extension shells out to `promptops`.
