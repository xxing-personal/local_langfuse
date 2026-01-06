# Evaluation Guide

Test prompts against datasets and score outputs with built-in scorers. The CLI is the evaluation runner; results are stored in SQLite.

## Overview

An evaluation run:

- Loads an eval spec (YAML) from file or the DB
- Resolves the prompt reference (label or version)
- Loads the dataset by name from the DB
- Executes the runner (sync, async LLM, realtime audio, or image)
- Scores each row and writes results to `eval_runs` and `eval_item_results`
- Writes multimedia artifacts to `.promptops/artifacts` when applicable

## Dataset Format (JSONL)

Each line is a JSON object with this shape (canonical type `DatasetRow` in `packages/core/src/jsonl/index.ts`):

```jsonl
{"input": {"name": "Alice"}, "expected": {"greeting": "Hello Alice!"}}
{"input": {"name": "Bob"}, "metadata": {"case": "short"}}
```

### Multimedia Fields

For image and audio evaluations, you can include `images` and `audio` arrays:

```jsonl
{
  "input": {"prompt": "Describe this"},
  "images": [{"path": "assets/images/cat.png", "mimeType": "image/png"}]
}
```

```jsonl
{
  "input": {"prompt": "Transcribe the audio"},
  "audio": [{"path": "assets/audio/sample.wav", "mimeType": "audio/wav", "transcript": "Hello"}]
}
```

**MediaRef Fields:**
- `path` (required): Relative path to the file.
- `mimeType` (optional): e.g., `image/png`, `audio/wav`.
- `transcript` (audio optional): Expected transcript.
- `description` (image optional): Description or caption.

### Conversation Format (Multi-Round)

For multi-round realtime evaluations, use the `conversation` field. This takes precedence over `audio`.

```jsonl
{
  "input": {"context": "Customer service call", "customer_id": "C123"},
  "conversation": [
    {"role": "user", "audio": {"path": "audio/turn1.wav"}, "expected": {"intent": "greeting"}},
    {"role": "user", "audio": {"path": "audio/turn2.wav"}, "expected": {"intent": "order_status"}},
    {"role": "user", "audio": {"path": "audio/turn3.wav"}}
  ],
  "expected": {"resolved": true}
}
```

### Dataset Storage

Datasets can be stored as:
- **Path**: The DB stores the file path. Media paths are resolved relative to the dataset file directory.
- **Blob**: The DB stores the JSONL content. Media paths are resolved relative to the project root.

The CLI import uses `path` storage; the extension dataset discovery uses `blob` storage (but validates paths relative to project root).

## Eval Spec Reference

Minimal spec:

```yaml
name: greeting-eval

dataset: greeting-inputs

prompt:
  name: greeting
  ref: label:production  # or version:3

runner:
  type: sync             # sync | realtime | image
  concurrency: 2
  retries: 1
  timeout: 30000

scorers:
  - type: contains
    field: output
    value: "Hello"
```

### Runner Defaults

If omitted:
- `runner.type`: `sync`
- `runner.concurrency`: `1`
- `runner.retries`: `0`
- `runner.timeout`: `undefined`

`concurrency`, `retries`, and `timeout` only apply to async execution.

### Realtime Runner Config

Used for audio/voice agents (text-to-speech or audio-to-audio).

```yaml
runner:
  type: realtime
  realtime:
    model: gpt-4o-realtime-preview-2024-12-17
    voice: alloy
    inputFormat: pcm16
    outputFormat: pcm16
    
    # Multi-round conversation config
    conversation:
      mode: sequential         # Currently only 'sequential' is supported
      waitForResponse: true    # Wait for assistant response before next turn
      interTurnDelayMs: 500    # Delay between turns
      
    # Scoring strategy
    scoring:
      mode: all                # per_round | final | all
      turnScorers:             # Optional: specific scorers for specific turns
        0: [intent_accuracy]
```

### Image Runner Config

Used for image generation or editing.

```yaml
runner:
  type: image
  image:
    mode: generate          # generate | edit
    model: gpt-image-1      # or dall-e-3, etc.
    size: 1024x1024
    quality: auto           # standard | hd
    style: vivid            # natural | vivid (DALL-E only)
    n: 1                    # Number of images to generate
    responseFormat: b64_json # b64_json | url
    
    # For 'edit' mode:
    edit:
      imageSource: images[0]      # Reference to dataset row media
      maskSource: images[1]       # Reference to dataset row media
      allowMissingMask: false
```

`edit.imageSource` and `edit.maskSource` accept:
- `images[N]` to reference dataset row images.
- A direct path (absolute or relative to project root).

## Scorers

All scorers evaluate against an output object.

- In **sync** mode, the runner provides `{ output: <compiled> }`.
- In **async** mode (LLM), the runner provides `{ output: <string>, usage: {...} }`.
- In **realtime** mode, the runner provides:
  ```json
  {
    "output": "Final transcript...",
    "artifacts": {
      "audio": [{"path": "...", "transcript": "..."}]
    },
    "turns": [...] // In conversation mode
  }
  ```
- In **image** mode, the runner provides:
  ```json
  {
    "output": "Image description or path...",
    "artifacts": {
      "images": [{"path": "...", "mimeType": "image/png"}]
    }
  }
  ```

Examples:
- Text output: `field: output`
- Chat output in sync mode: `field: output.0.content`
- First generated image path: `field: artifacts.images.0.path`
- Audio transcript: `field: artifacts.audio.0.transcript`

### Standard Scorers

#### exact_match
```yaml
- type: exact_match
  field: output
  expected_field: greeting
  case_sensitive: false
```

#### contains
```yaml
- type: contains
  field: output
  value: "Hello"
```

#### regex
```yaml
- type: regex
  field: output
  pattern: "^Hello\\s+\\w+"
  flags: "i"
```

#### llm_judge
```yaml
- type: llm_judge
  rubric: |
    Score the output from 0 to 1 and respond with JSON.
```
`llm_judge` uses the same provider/model as the run by default, but can be overridden.

### Multimedia Scorers

#### image_exists
Checks if at least one image artifact was generated.
```yaml
- type: custom
  name: image_exists
```

#### audio_exists
Checks if at least one audio artifact was generated.
```yaml
- type: custom
  name: audio_exists
```

## Artifacts

Realtime and image runners write artifacts to disk to keep the database small.

**Location:**
```
.promptops/artifacts/evals/<runId>/rows/<rowIndex>/
```

**Structure (Realtime/Audio):**
- `output_audio_0.wav` (Single turn)
- `conversation.json` (Multi-turn manifest)
- `turn_0_assistant.wav`, `turn_0_assistant.txt`
- `turn_1_assistant.wav`, `turn_1_assistant.txt`

**Structure (Image):**
- `output_image_0.png`
- `output_image_1.png`

**Cleanup:**
Use the CLI to prune old artifacts:
```bash
promptops artifact prune --keep-last 10
```

## Storage

- **Eval specs**: `eval_specs` table
- **Eval runs**: `eval_runs` table (includes `run_metadata_json` with runner config)
- **Results**: `eval_item_results` table (includes `output_json` with artifact paths)

Use `promptops eval results <run-id>` to inspect stored results via CLI, or use the VS Code extension for a rich view.
