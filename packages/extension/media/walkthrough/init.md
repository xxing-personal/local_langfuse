# Initialize PromptOps

PromptOps uses a local SQLite database to store your prompts, datasets, evaluations, and observability data.

## Getting Started

1. Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`)
2. Run "PromptOps: Initialize Database"
3. The database will be created at `.promptops/prompts.db` in your workspace

## What's Created

- **prompts** table - Stores prompt metadata and content
- **prompt_versions** table - Version history for each prompt
- **prompt_labels** table - Named references (e.g., "production", "staging")
- **datasets** table - Evaluation datasets in JSONL format
- **eval_specs** table - Evaluation specifications
- **eval_runs** table - Evaluation run history
- **runs** table - SDK observability logs

## Next Steps

After initialization, you can:
- Create your first prompt
- Import existing prompts from files
- Set up evaluation datasets
