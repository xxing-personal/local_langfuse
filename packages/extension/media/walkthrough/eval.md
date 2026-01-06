# Running Evaluations

PromptOps includes a built-in evaluation system for testing prompts.

## Create a Dataset

1. Prepare a JSONL file with test cases:
```json
{"input": {"name": "Alice"}, "expected": {"output": "Hello Alice!"}}
{"input": {"name": "Bob"}, "expected": {"output": "Hello Bob!"}}
```

2. Import the dataset:
   - Click "+" in the Datasets view
   - Select your JSONL file

## Create an Eval Spec

1. Click "+" in the Evaluations view
2. Select a dataset and prompt
3. The spec YAML will be generated:

```yaml
name: greeting_test
dataset: test_dataset
prompt:
  name: greeting
  ref: label:production
scorers:
  - type: exact_match
    field: output
    expected_field: output
```

## Available Scorers

- **exact_match** - Exact string comparison
- **contains** - Check if output contains a substring
- **regex** - Match output against a pattern
- **llm_judge** - Use an LLM to evaluate quality

## Running Evaluations

From the command line:
```bash
promptops eval run greeting_test.eval.yaml
```

## Viewing Results

1. Expand an eval spec in the tree view
2. Click on a run to see results
3. Review pass/fail status for each row
