# Template Syntax Reference

Local PromptOps uses a Handlebars-like template syntax implemented in `@local-promptops/core`. The TypeScript SDK and CLI use the core implementation. The Python SDK has a compatible but smaller feature set.

## Variables

### Basic Variables

Use double curly braces to insert variables:

```
Hello {{name}}!
```

With `{ name: "Alice" }` produces:

```
Hello Alice!
```

### Nested Variables

Access nested object properties with dot notation:

```
Hello {{user.name}}! Your email is {{user.contact.email}}.
```

### Raw Injection (TypeScript / core)

Triple braces insert raw values. Objects and arrays are JSON-stringified:

```
Payload: {{{payload}}}
```

### Missing Variables

- Strict mode throws an error when a variable is missing.
- Non-strict mode leaves the placeholder as-is.

The SDKs default to strict mode.

---

## Conditionals

### if

```
{{#if premium}}
Welcome, premium member!
{{/if}}
```

### if-else

```
{{#if loggedIn}}
Welcome back!
{{else}}
Please log in.
{{/if}}
```

### unless

```
{{#unless muted}}
You have notifications.
{{/unless}}
```

In the TypeScript/core compiler, empty arrays and empty strings are treated as falsy.

---

## Loops

### each

```
{{#each items}}
- {{this}}
{{/each}}
```

### each with Alias

```
{{#each users as |user|}}
- {{user.name}} ({{user.email}})
{{/each}}
```

### Loop Variables (TypeScript / core)

Inside loops, these variables are available:

- `{{this}}` Current item
- `{{@index}}` Zero-based index
- `{{@first}}` True on first item
- `{{@last}}` True on last item

Example:

```
{{#each items as |item|}}
{{@index}}. {{item}}{{#unless @last}}, {{/unless}}
{{/each}}
```

---

## Nested Blocks

The TypeScript/core compiler supports nested `#if`, `#unless`, and `#each` blocks. Keep Python templates flat (see compatibility below).

---

## Chat Prompts

Chat prompts are JSON arrays of `{ role, content }`. Only the `content` fields are templated.

```markdown
---
name: assistant
type: chat
---
[
  {"role": "system", "content": "You are {{persona}}."},
  {"role": "user", "content": "Question: {{question}}"}
]
```

---

## TypeScript vs Python Compatibility

| Feature | TypeScript / core | Python |
|---------|-------------------|--------|
| `{{var}}`, `{{var.path}}` | Yes | Yes |
| `{{{var}}}` raw injection | Yes | No |
| `#if`, `#unless`, `{{else}}` | Yes | Yes |
| `#each` loop | Yes | Yes |
| `#each` alias | Yes | Yes |
| `{{this}}` | Yes | Yes |
| `{{@index}}`, `{{@first}}`, `{{@last}}` | Yes | Yes |
| Nested blocks | Yes | No (keep flat) |

If you need cross-SDK compatibility, stick to the common subset: variables, dot paths, `#if`/`#unless`, `#each` loops with `@index`/`@first`/`@last`, and `{{this}}`. Avoid nested blocks and raw `{{{var}}}` injection.
