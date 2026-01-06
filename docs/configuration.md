# Configuration

Customize Local PromptOps behavior through settings and environment variables.

## Database Location

### Default Path

The default database location is `.promptops/prompts.db` in your project root.

### Custom Path

#### CLI

```bash
promptops --db /path/to/prompts.db prompt list
```

#### TypeScript SDK

```typescript
import { PromptManager } from '@local-promptops/sdk';

const manager = new PromptManager('/custom/path/prompts.db');
```

#### Python SDK

```python
from local_promptops import PromptManager

with PromptManager("/custom/path/prompts.db") as manager:
    pass
```

#### VS Code Extension

```json
{
  "promptops.databasePath": "./db/prompts.db"
}
```

---

## Protected Labels

Protected labels require `--force` in the CLI to modify.

### CLI (Database Settings)

Protected labels are stored in the `settings` table as JSON under the `protected_labels` key.

```sql
-- View
SELECT value FROM settings WHERE key = 'protected_labels';

-- Update
UPDATE settings SET value = '["production", "staging"]'
WHERE key = 'protected_labels';
```

Default value (from migrations):

```
["production"]
```

### VS Code Extension

The extension uses its own setting for confirmation prompts:

```json
{
  "promptops.protectedLabels": ["production", "staging"]
}
```

This does not read from the database settings table.

---

## LLM Provider Environment Variables

These are used by the CLI evaluation runner when `--model` is provided:

| Variable | Description |
|----------|-------------|
| `OPENAI_API_KEY` | OpenAI API key for `gpt-*`, `o1*`, `o3*`, `o4*`, `dall-e*` |
| `ANTHROPIC_API_KEY` | Anthropic API key for `claude-*` models |
| `GOOGLE_API_KEY` | Google API key for `gemini-*` models |

---

## VS Code Extension Settings

| Setting | Description | Default |
|---------|-------------|---------|
| `promptops.databasePath` | Path to SQLite database | `.promptops/prompts.db` |
| `promptops.protectedLabels` | Labels requiring confirmation | `["production", "staging"]` |
| `promptops.autoRefresh` | Auto-refresh views | `true` |
| `promptops.openaiApiKey` | OpenAI API key (Prompt Playground) | `""` |
| `promptops.showVariableDecorations` | Show variable highlights | `true` |
| `promptops.enableCodeLens` | Show CodeLens actions | `true` |

---

## Prompt Configuration

Prompts include YAML frontmatter. Only `name` and `type` are required; all other fields are optional and preserved as JSON.

Supported prompt types: `text`, `chat`, `image`, `realtime`.

Example:

```markdown
---
name: greeting
type: text
description: A friendly greeting prompt
model:
  provider: openai
  model: gpt-4
  temperature: 0.7
  maxTokens: 1024
vars:
  - name: name
    type: string
output:
  format: text
---

Hello {{name}}!
```

Accessing configuration:

```typescript
const prompt = manager.getPrompt('greeting');

console.log(prompt.config.model?.model);       // gpt-4
console.log(prompt.config.model?.temperature); // 0.7
```

Realtime-specific fields include `voice` and `modalities`.

---

## Project Structure

Recommended project structure:

```
my-project/
├── .promptops/
│   └── prompts.db          # SQLite database
├── prompts/
│   ├── greeting.prompt.md  # Prompt source files
│   ├── summarizer.prompt.md
│   └── code-review.prompt.md
├── evals/
│   ├── greeting-eval.yaml  # Evaluation specs
│   └── test-data.jsonl     # Test datasets
├── src/
│   └── app.ts              # Application code
└── package.json
```

### Git Configuration

**.gitignore options:**

```gitignore
# Option 1: Ignore database (rebuild from source)
.promptops/

# Option 2: Track database (share state)
# (do not add .promptops/ to gitignore)

# Option 3: Ignore WAL files only
.promptops/*.db-wal
.promptops/*.db-shm
```

**Recommendation:** For solo projects, tracking the database is convenient. For teams, consider rebuilding in CI.
