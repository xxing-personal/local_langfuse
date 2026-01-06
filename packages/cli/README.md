# @local-promptops/cli

Command-line interface for local-promptops - manage prompts, labels, evaluations, and database operations.

## Installation

```bash
# From the monorepo
cd packages/cli
pnpm build
pnpm link --global

# Or run directly
npx @local-promptops/cli
```

## Quick Start

```bash
# Initialize a new project
promptops init

# Import a prompt
promptops prompt import greeting.prompt.md

# Set production label
promptops label set greeting production 1

# List prompts
promptops prompt list

# Run an evaluation
promptops eval run my-eval.yaml
```

## Commands

### Global Options

```bash
--db <path>      Path to database file (default: .promptops/prompts.db)
--verbose        Enable verbose output
--help           Show help
--version        Show version
```

### init

Initialize a new promptops database.

```bash
promptops init [options]

Options:
  -f, --force    Force overwrite existing database
```

Creates `.promptops/prompts.db` with the schema and runs migrations.

### prompt

Manage prompts.

#### prompt list

List all prompts in the database.

```bash
promptops prompt list [options]

Options:
  -f, --format <format>  Output format: table, json, names (default: table)
```

Examples:
```bash
# Table format (default)
promptops prompt list
# Prompts:
#   greeting (text) v2 [production, staging]
#     A friendly greeting prompt
#   assistant (chat) v1 [production]

# JSON format
promptops prompt list --format json

# Names only (useful for scripting)
promptops prompt list --format names
```

#### prompt import

Import a prompt from a `.prompt.md` file.

```bash
promptops prompt import <file> [options]

Options:
  -l, --label <label>  Label to assign to the imported version
```

Prompt file format:
```markdown
---
name: greeting
type: text
description: A friendly greeting prompt
config:
  temperature: 0.7
---
Hello {{name}}!

{{#if location}}
Welcome to {{location}}.
{{/if}}
```

Examples:
```bash
# Import and create/update prompt
promptops prompt import greeting.prompt.md

# Import and set label
promptops prompt import greeting.prompt.md --label production
```

#### prompt export

Export a prompt to a file or stdout.

```bash
promptops prompt export <name> [options]

Options:
  -o, --output <file>     Output file path (defaults to stdout)
  --version <number>      Specific version to export
  -l, --label <label>     Label to export
```

Examples:
```bash
# Export to stdout
promptops prompt export greeting

# Export to file
promptops prompt export greeting -o greeting.prompt.md

# Export specific version
promptops prompt export greeting --version 2

# Export by label
promptops prompt export greeting --label staging
```

### label

Manage prompt labels.

#### label list

List labels for all prompts or a specific prompt.

```bash
promptops label list [prompt]
```

Examples:
```bash
# List all labels
promptops label list
# Labels:
#   greeting:production -> v1
#   greeting:staging -> v2
#   assistant:production -> v1

# List labels for specific prompt
promptops label list greeting
```

#### label set

Set a label to point to a specific version.

```bash
promptops label set <prompt> <label> <version> [options]

Options:
  -f, --force  Force update even if label is protected
```

Examples:
```bash
# Set production to version 1
promptops label set greeting production 1

# Promote staging to production
promptops label set greeting production 2

# Force update protected label
promptops label set greeting production 1 --force
```

#### label remove

Remove a label from a prompt.

```bash
promptops label remove <prompt> <label> [options]

Options:
  -f, --force  Force remove even if label is protected
```

Examples:
```bash
promptops label remove greeting staging
```

### eval

Run and manage evaluations.

#### eval run

Run an evaluation from a spec file.

```bash
promptops eval run <spec> [options]

Options:
  -c, --concurrency <number>  Concurrent evaluation threads
  --dry-run                   Parse and validate without executing
```

Eval spec format (`my-eval.yaml`):
```yaml
name: greeting-eval
description: Test the greeting prompt
prompt: greeting
label: production
dataset: test-greetings
scorers:
  - type: exact_match
    field: output
    expected_field: expected_output
  - type: contains
    field: output
    value: "Hello"
  - type: regex
    field: output
    pattern: "^Hello \\w+!$"
```

Examples:
```bash
# Run evaluation
promptops eval run my-eval.yaml
# Evaluation completed:
#   Run ID: abc123def456
#   Total rows: 100
#   Success: 98
#   Errors: 2
#   Duration: 1234ms
#
# Scores:
#   exact_match: mean=0.95, pass=95.0%
#   contains: mean=1.00, pass=100.0%

# Dry run (validate without executing)
promptops eval run my-eval.yaml --dry-run

# With concurrency
promptops eval run my-eval.yaml --concurrency 4
```

#### eval list

List all evaluation specs.

```bash
promptops eval list
```

Output:
```
Evaluation specs:
  greeting-eval - 5 runs (last: done)
  assistant-eval - 2 runs (last: failed)
```

#### eval results

Show results for a specific evaluation run.

```bash
promptops eval results <run-id>
```

Examples:
```bash
promptops eval results abc123def456
# Eval run: abc123def456
# Status: done
# Started: 2024-01-15T10:30:00Z
# Finished: 2024-01-15T10:30:05Z
#
# Summary:
# {
#   "totalRows": 100,
#   "passRate": 0.95
# }
#
# Results (100 rows):
#   Row 0: PASS
#   Row 1: PASS
#   Row 2: FAIL
#   ...

# With verbose output
promptops eval results abc123def456 --verbose
```

### db

Database management commands.

#### db stats

Show database statistics.

```bash
promptops db stats
```

Output:
```
Database statistics:
  Prompts: 5
  Versions: 12
  Labels: 8
  Datasets: 3
  Eval specs: 2
  Eval runs: 10
  Runs: 1250
  Database size: 2.5 MB
```

#### db doctor

Run database health checks and optional maintenance.

```bash
promptops db doctor [options]

Options:
  --vacuum                 Compact the database
  --no-check-foreign-keys  Skip foreign key checks
  --no-check-orphans       Skip orphan record checks
```

Examples:
```bash
# Basic health check
promptops db doctor
# Database health check:
#   Integrity: OK
#   Foreign keys: OK

# With vacuum
promptops db doctor --vacuum
# Database health check:
#   Integrity: OK
#   Foreign keys: OK
#
# Database vacuumed.
```

## Prompt File Format

Prompts are stored in `.prompt.md` files with YAML frontmatter:

```markdown
---
name: my-prompt          # Required: unique identifier
type: text               # Required: 'text' or 'chat'
description: Optional    # Optional: description
config:                  # Optional: model config
  temperature: 0.7
  max_tokens: 1000
---
Your prompt content here with {{variables}}.

{{#if condition}}
Conditional content.
{{else}}
Alternative content.
{{/if}}

{{#each items as |item|}}
- {{item.name}}: {{item.value}}
{{/each}}
```

### Chat Prompts

For chat prompts, use JSON array format:

```markdown
---
name: assistant
type: chat
---
[
  {"role": "system", "content": "You are {{persona}}."},
  {"role": "user", "content": "{{query}}"}
]
```

## Eval Spec Format

Evaluation specs are YAML files:

```yaml
name: my-eval              # Required: unique name
description: Description   # Optional
prompt: prompt-name        # Required: prompt to evaluate
label: production          # Optional: label (default: production)
version: 1                 # Optional: specific version (overrides label)
dataset: dataset-name      # Required: dataset to use

scorers:                   # Required: list of scorers
  - type: exact_match
    field: output
    expected_field: expected_output

  - type: contains
    field: output
    value: "expected substring"
    threshold: 1.0         # Optional: min score to pass (default: 1.0)

  - type: regex
    field: output
    pattern: "^\\d{3}-\\d{4}$"

  - type: llm_judge
    field: output
    criteria: "Is the response helpful and accurate?"
    model: gpt-4           # Optional: model to use
```

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `PROMPTOPS_DB` | Database path | `.promptops/prompts.db` |
| `PROMPTOPS_VERBOSE` | Enable verbose mode | `false` |

## Exit Codes

| Code | Description |
|------|-------------|
| 0 | Success |
| 1 | Error (invalid input, database error, etc.) |

## Examples

### Complete Workflow

```bash
# 1. Initialize project
mkdir my-project && cd my-project
promptops init

# 2. Create prompt file
cat > greeting.prompt.md << 'EOF'
---
name: greeting
type: text
description: A personalized greeting
---
Hello {{name}}!
{{#if company}}You work at {{company}}.{{/if}}
EOF

# 3. Import prompt
promptops prompt import greeting.prompt.md

# 4. Set production label
promptops label set greeting production 1

# 5. Create updated version
cat > greeting.prompt.md << 'EOF'
---
name: greeting
type: text
description: A personalized greeting v2
---
Hi {{name}}! 👋
{{#if company}}Great to see someone from {{company}}.{{/if}}
EOF

promptops prompt import greeting.prompt.md

# 6. Test in staging
promptops label set greeting staging 2

# 7. Promote to production
promptops label set greeting production 2

# 8. View status
promptops prompt list
promptops label list greeting
promptops db stats
```

## License

MIT
