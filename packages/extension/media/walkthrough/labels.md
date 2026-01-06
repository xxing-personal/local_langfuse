# Using Labels

Labels let you reference specific prompt versions by name instead of version number.

## Common Labels

- **production** - The version currently used in production
- **staging** - The version being tested before production
- **development** - The latest development version

## Setting Labels

1. Expand a prompt in the tree view
2. Right-click on a version
3. Select "Set Label"
4. Enter the label name

Or use the Command Palette:
- Run "PromptOps: Set Label"

## Protected Labels

By default, `production` and `staging` labels require confirmation before changes.

Configure protected labels in settings:
```json
{
  "promptops.protectedLabels": ["production", "staging", "release"]
}
```

## Using Labels in Code

```typescript
// TypeScript SDK
const prompt = manager.getPrompt('greeting', { label: 'production' });

// Python SDK
prompt = manager.get_prompt('greeting', label='production')
```

## Best Practices

1. Always use labels in production code (not version numbers)
2. Keep `production` pointed at tested, stable versions
3. Use `staging` for pre-production testing
4. Create custom labels for experiments and A/B tests
