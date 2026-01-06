# Import Your First Prompt

PromptOps supports `.prompt.md` files with YAML frontmatter.

## File Format

```markdown
---
name: greeting
type: text
description: A friendly greeting prompt
---

Hello {{name}}! Welcome to {{place}}.
```

## Importing

1. Open the Command Palette
2. Run "PromptOps: Import Prompt"
3. Select your `.prompt.md` file

## Creating from Scratch

1. Click the "+" button in the Prompts view
2. Enter a name and select the type (text or chat)
3. Start editing!

## Prompt Types

- **text**: Simple text templates with `{{variable}}` placeholders
- **chat**: JSON array of messages for chat models

## Template Variables

Use `{{variable}}` syntax for dynamic content:
- `{{name}}` - Simple variable
- `{{user.name}}` - Nested property access
- `{{#if condition}}...{{/if}}` - Conditionals
- `{{#each items}}...{{/each}}` - Loops
