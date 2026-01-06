# CLI Reference

Reference for the `promptops` command-line interface.

## Installation

```bash
# Global installation
npm install -g @local-promptops/cli

# Or use npx (no install)
npx promptops <command>

# Or with pnpm
pnpm add -g @local-promptops/cli
```

## Global Options

These options work with all commands:

| Option | Description | Default |
|--------|-------------|---------|
| `-d, --db <path>` | Path to SQLite database | `.promptops/prompts.db` |
| `-v, --verbose` | Enable verbose output | `false` |
| `--help` | Show help | - |
| `--version` | Show version | - |

## Commands

### init

Initialize a new PromptOps database.

```bash
promptops init [options]
```

**Options:**
- `-f, --force` Overwrite existing database

**Examples:**
```bash
promptops init
promptops init --db ./data/prompts.db
promptops init --force
```

---

### prompt list

List all prompts in the database.

```bash
promptops prompt list [options]
```

**Options:**
- `-f, --format <type>` Output format: `table`, `json`, `names` (default: `table`)

**Examples:**
```bash
promptops prompt list
promptops prompt list --format json
promptops prompt list --format names
```

---

### prompt import

Import a prompt from a Markdown file.

```bash
promptops prompt import <file> [options]
```

**Arguments:**
- `<file>` Path to `.prompt.md` file

**Options:**
- `-l, --label <name>` Label to assign to imported version

**Notes:**
- YAML frontmatter must include `name` and `type`.
- Supported prompt types: `text`, `chat`, `image`, `realtime`.
- Content is deduplicated by content hash; identical content will reuse the existing version.
- Protected labels (default: `production`) cannot be set during import.

---

### prompt export

Export a prompt to a file or stdout.

```bash
promptops prompt export <name> [options]
```

**Options:**
- `-o, --output <file>` Write to file instead of stdout
- `--version <n>` Export specific version
- `-l, --label <name>` Export version with label

---

### label list

List labels for a prompt or all prompts.

```bash
promptops label list [prompt]
```

---

### label set

Set a label to point to a specific version.

```bash
promptops label set <prompt> <label> <version> [options]
```

**Options:**
- `-f, --force` Allow modifying protected labels

---

### label remove

Remove a label from a prompt.

```bash
promptops label remove <prompt> <label> [options]
```

**Options:**
- `-f, --force` Allow removing protected labels

**Notes:**
- The `latest` label cannot be removed.

---

### dataset import

Import a dataset from a JSONL file (one JSON object per line).

```bash
promptops dataset import <file> [options]
```

**Options:**
- `-n, --name <name>` Dataset name (defaults to filename)

**Row format:**
```jsonl
{"input": {"name": "Alice"}, "expected": {"greeting": "Hello Alice!"}}
```

Rows may also include `metadata`, `audio`, or `images` fields for multimedia evals.

---

### dataset list

List all datasets.

```bash
promptops dataset list [options]
```

**Options:**
- `-f, --format <format>` Output format: `table`, `json`

---

### eval run

Run an evaluation spec (sync, async, realtime audio, or image).

```bash
promptops eval run <spec> [options]
```

**Arguments:**
- `<spec>` Eval spec name (from DB) or path to `.yaml`/`.yml` file

**Options:**
- `-c, --concurrency <number>` Concurrent evaluation threads
- `-m, --model <model>` Model to use (e.g., `gpt-4`, `claude-3-opus`, `gemini-2.0-flash`)
- `--dry-run` Parse and validate without executing
- `--sync` Force sync mode (no LLM calls)
- `--api-key <key>` OpenAI API key for realtime/image runners
- `--artifact-dir <dir>` Base directory for artifacts (default: `.promptops/artifacts`)
- `--project-root <dir>` Project root for resolving relative media paths

**Runner selection:**
- If the spec uses `runner.type: realtime` or `runner.type: image`, async execution is required.
- Otherwise, `--model` triggers async mode; `--sync` forces compile-only.

**Examples:**
```bash
# Sync mode (compile-only)
promptops eval run greeting-eval.yaml --sync

# Async LLM execution (provider inferred from model)
promptops eval run greeting-eval.yaml --model gpt-4

# Realtime audio eval (OpenAI)
promptops eval run voice-eval.yaml --model gpt-4o-realtime-preview-2024-12-17

# Image eval (OpenAI)
promptops eval run image-eval.yaml --model gpt-image-1
```

---

### eval import

Import an evaluation spec from a YAML file.

```bash
promptops eval import <file> [options]
```

**Options:**
- `-f, --force` Overwrite existing spec with same name

---

### eval list

List all evaluation specs.

```bash
promptops eval list
```

---

### eval results

Show results for an evaluation run.

```bash
promptops eval results <run-id>
```

Use `--verbose` to print inputs/outputs for each row.

---

### runs preview

Preview runs in a JSONL file.

```bash
promptops runs preview <file> [options]
```

**Options:**
- `-f, --format <format>` Output format: `table`, `json`

---

### runs import

Import runs from a JSONL file.

```bash
promptops runs import <file> [options]
```

**Options:**
- `-i, --interactive` Interactive selection mode
- `-s, --select <ranges>` Select by line numbers (e.g., `1,3,5-10`)
- `-p, --prompt <name>` Filter by prompt name
- `--skip-duplicates` Skip duplicate IDs (default: true)
- `--no-skip-duplicates` Error on duplicate IDs
- `--dry-run` Validate without importing
- `-f, --format <format>` Output format: `text`, `json`

---

### artifact list

List evaluation artifact directories.

```bash
promptops artifact list
```

---

### artifact prune

Prune old evaluation artifacts.

```bash
promptops artifact prune [options]
```

**Options:**
- `-k, --keep-last <n>` Keep the last N runs (default: 5)
- `--dry-run` Show what would be deleted without deleting

---

### db stats

Show database statistics.

```bash
promptops db stats
```

---

### db doctor

Check database integrity and optional maintenance.

```bash
promptops db doctor [options]
```

**Options:**
- `--vacuum` Compact database file
- `--no-check-foreign-keys` Skip foreign key checks
- `--no-check-orphans` Skip orphan record checks

---

## Environment Variables

Used by the CLI evaluation runner:

| Variable | Description |
|----------|-------------|
| `OPENAI_API_KEY` | OpenAI API key for `gpt-*`, `o1*`, `o3*`, and `dall-e`/image/realtime models |
| `ANTHROPIC_API_KEY` | Anthropic API key for `claude-*` models |
| `GOOGLE_API_KEY` | Google API key for `gemini-*` models |
