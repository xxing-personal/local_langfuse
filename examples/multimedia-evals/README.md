# Multimedia Evals - Comprehensive Guide

This guide covers building, configuring, and testing the multimedia evaluation capabilities of PromptOps, including realtime audio and image generation/editing evaluations.

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Building the Packages](#building-the-packages)
3. [Project Setup](#project-setup)
4. [Realtime Audio Evaluations](#realtime-audio-evaluations)
5. [Image Generation Evaluations](#image-generation-evaluations)
6. [Image Edit Evaluations](#image-edit-evaluations)
7. [Viewing Results](#viewing-results)
8. [Artifact Management](#artifact-management)
9. [Troubleshooting](#troubleshooting)

---

## Prerequisites

- **Node.js 18+** (required for WebSocket support)
- **pnpm** (package manager)
- **OpenAI API Key** with access to:
  - Realtime API (`gpt-4o-realtime-preview`)
  - Images API (`dall-e-3`, `gpt-image-1`)

---

## Building the Packages

### 1. Build Core Package

```bash
cd /path/to/local_langfuse
pnpm --filter @local-promptops/core run build
```

### 2. Build CLI Package

```bash
pnpm --filter @local-promptops/cli run build
```

### 3. Build Extension (optional, for VS Code UI)

```bash
pnpm --filter @local-promptops/extension run build
```

### Quick Build All

```bash
pnpm run build:all
# Or build core and CLI together:
pnpm --filter @local-promptops/core run build && pnpm --filter @local-promptops/cli run build
```

---

## Project Setup

### 1. Navigate to Examples Directory

```bash
cd examples/multimedia-evals
```

### 2. Set Up CLI Alias (Recommended)

For convenience, set up an alias to the CLI. From the `examples/multimedia-evals` directory:

```bash
# Option A: Create an alias (add to ~/.bashrc or ~/.zshrc for persistence)
alias promptops="node ../../packages/cli/dist/index.js"

# Option B: Use the full path each time
# node ../../packages/cli/dist/index.js <command>
```

All commands below assume you've set up the alias. If not, replace `promptops` with `node ../../packages/cli/dist/index.js`.

### 3. Initialize PromptOps Project

```bash
# From the examples/multimedia-evals directory
promptops init
```

This creates the `.promptops/` directory structure:
```
.promptops/
├── prompts.db            # SQLite database for prompts, datasets, evals
└── artifacts/
    └── evals/            # Output artifacts (audio/images)
```

### 4. Set OpenAI API Key

```bash
export OPENAI_API_KEY=sk-your-api-key-here
```

### 5. Import Prompts

```bash
# Import all prompts from the prompts directory
promptops prompt import prompts/support-agent.prompt
promptops prompt import prompts/image-generator.prompt
promptops prompt import prompts/image-editor.prompt
```

### 6. Import Datasets

```bash
# Import all datasets
promptops dataset import datasets/audio-support.jsonl --name audio-support
promptops dataset import datasets/image-prompts.jsonl --name image-prompts
promptops dataset import datasets/image-edits.jsonl --name image-edits
```

### 7. Verify Setup

```bash
# List prompts
promptops prompt list

# List datasets
promptops dataset list
```

---

## Realtime Audio Evaluations

### Overview

Realtime evaluations use OpenAI's Realtime API via WebSocket to process audio files and generate voice responses.

### Dataset Format (`datasets/audio-support.jsonl`)

```json
{
  "input": {
    "context": "Customer calling about order status",
    "customer_id": "C12345"
  },
  "audio": [
    {
      "path": "../assets/sample-audio.wav",
      "mimeType": "audio/wav",
      "transcript": "Hi, I'm calling to check on my order..."
    }
  ],
  "expected": {
    "intent": "order_status",
    "sentiment": "concerned"
  }
}
```

### Prompt Template (`prompts/support-agent.prompt`)

```handlebars
---
name: support-agent
type: text
description: AI support agent for handling customer calls
---
You are a helpful customer support agent for an e-commerce company.

Context: {{context}}
Customer ID: {{customer_id}}

{{#if audio}}
The customer has provided an audio message. Listen carefully and respond appropriately.
Audio transcript: {{audio[0].transcript}}
{{/if}}

Please respond in a warm, professional tone.
```

### Eval Spec (`evals/realtime-eval.yaml`)

```yaml
name: support-agent-eval
dataset: audio-support
prompt:
  name: support-agent
  ref: label:latest
runner:
  type: realtime
  concurrency: 2
  retries: 1
  realtime:
    model: gpt-4o-realtime-preview
    voice: alloy
    input_format: pcm16
    output_format: pcm16
scorers:
  - type: contains
    field: output
    value: order
  - type: llm_judge
    rubric: |
      Evaluate the support agent's response based on:
      1. Did they acknowledge the customer's concern? (0.25 points)
      2. Did they correctly identify the intent? (0.25 points)
      3. Was the response helpful and actionable? (0.25 points)
      4. Was the tone professional and empathetic? (0.25 points)
```

### Running Realtime Eval

```bash
# Standard run
promptops eval run evals/realtime-eval.yaml

# Verbose mode (shows detailed progress)
promptops eval run evals/realtime-eval.yaml --verbose

# Debug mode (shows WebSocket messages)
DEBUG_REALTIME_AUDIO=1 promptops eval run evals/realtime-eval.yaml --verbose
```

### Expected Output

```
Starting evaluation: support-agent-eval
Dataset: audio-support (3 rows)
Runner: realtime

Row 1/3: PASS [1 audio, 0 images] score=0.85
Row 2/3: PASS [1 audio, 0 images] score=0.90
Row 3/3: PASS [1 audio, 0 images] score=0.88

Evaluation completed:
  Run ID: abc123def456
  Total rows: 3
  Success: 3
  Errors: 0
  Duration: 12500ms
```

### Output Artifacts

Audio responses are saved to:
```
.promptops/artifacts/evals/<runId>/rows/<rowIndex>/
└── output_audio_0.wav
```

---

## Image Generation Evaluations

### Overview

Image generation evaluations use OpenAI's Images API to generate images from text prompts.

### Dataset Format (`datasets/image-prompts.jsonl`)

```json
{
  "input": {
    "subject": "sunset over mountains",
    "style": "photorealistic",
    "mood": "serene"
  },
  "expected": {
    "contains_elements": ["mountains", "sun", "sky", "warm colors"]
  }
}
```

### Prompt Template (`prompts/image-generator.prompt`)

```handlebars
---
name: image-generator
type: text
description: Prompt for generating images with DALL-E
---
Create a {{style}} image of {{subject}}.

The mood should be {{mood}}.

Requirements:
- High quality and detailed
- Appropriate composition
- Clear subject focus
```

### Eval Spec (`evals/image-eval.yaml`)

```yaml
name: image-gen-eval
dataset: image-prompts
prompt:
  name: image-generator
  ref: label:latest
runner:
  type: image
  concurrency: 3
  retries: 2
  image:
    model: dall-e-3
    size: 1024x1024
    quality: standard
    style: vivid
scorers:
  - type: llm_judge
    rubric: |
      Evaluate if the generated image matches the requested subject and style.

      Consider:
      1. Does the image clearly depict the requested subject?
      2. Does the style match what was requested?
      3. Is the mood/atmosphere appropriate?
      4. Is the image quality acceptable?

      Score from 0 to 1 based on how well the image meets these criteria.
```

### Running Image Gen Eval

```bash
promptops eval run evals/image-eval.yaml --verbose
```

### Image Runner Options

| Option | Values | Default | Description |
|--------|--------|---------|-------------|
| `model` | `dall-e-2`, `dall-e-3`, `gpt-image-1` | `dall-e-3` | Image model |
| `size` | `256x256`, `512x512`, `1024x1024`, `1792x1024`, `1024x1792`, `auto` | `1024x1024` | Output size |
| `quality` | `standard`, `hd`, `low`, `medium`, `high`, `auto` | `auto` | Image quality |
| `style` | `vivid`, `natural` | (none) | DALL-E 3 style |
| `n` | 1-10 | 1 | Number of images |
| `response_format` | `b64_json`, `url` | `b64_json` | Response format |
| `background` | `transparent`, `opaque`, `auto` | (none) | GPT-Image-1 only |
| `output_format` | `png`, `jpeg`, `webp` | (none) | GPT-Image-1 only |

---

## Image Edit Evaluations

### Overview

Image edit evaluations use OpenAI's Image Edit API to perform inpainting and editing on existing images.

### Dataset Format (`datasets/image-edits.jsonl`)

```json
{
  "input": {
    "edit_instruction": "Add a sunset sky in the background"
  },
  "images": [
    { "path": "../assets/sample-base.png" }
  ]
}
```

With mask for targeted edits:
```json
{
  "input": {
    "edit_instruction": "Replace the object in the masked area with a tree"
  },
  "images": [
    { "path": "../assets/sample-base.png" },
    { "path": "../assets/sample-mask.png" }
  ]
}
```

### Prompt Template (`prompts/image-editor.prompt`)

```handlebars
---
name: image-editor
description: AI image editor for inpainting and editing tasks
type: text
---

Edit the image according to the following instruction:

{{edit_instruction}}

Ensure the edit blends naturally with the surrounding image content.
```

### Eval Spec (`evals/image-edit-eval.yaml`)

```yaml
name: image-edit-eval
dataset: image-edits
prompt:
  name: image-editor
  ref: label:latest
runner:
  type: image
  concurrency: 2
  retries: 2
  image:
    mode: edit                    # Enable edit mode
    model: gpt-image-1            # Supports edits
    size: 1024x1024
    quality: auto
    response_format: b64_json
    edit:
      image_source: images[0]     # Source image from dataset
      mask_source: images[1]      # Optional mask
      allow_missing_mask: true    # Don't fail if mask missing
scorers:
  - type: llm_judge
    rubric: |
      Evaluate if the image edit was applied correctly:

      1. Does the edited area match the edit instruction?
      2. Is the edit seamlessly blended with the original image?
      3. Does the rest of the image remain unchanged?
      4. Is the overall quality maintained?

      Score from 0 to 1 based on these criteria.
```

### Running Image Edit Eval

```bash
promptops eval run evals/image-edit-eval.yaml --verbose
```

### Edit Mode Options

| Option | Description |
|--------|-------------|
| `mode: edit` | Enables image editing mode |
| `edit.image_source` | Path reference like `images[0]` or direct file path |
| `edit.mask_source` | Optional mask path reference |
| `edit.allow_missing_mask` | If true, continues without mask when not provided |

### Creating Sample Assets for Testing

You'll need to create base images for edit testing. Here's a quick way:

```bash
# Create a simple test image using ImageMagick
convert -size 512x512 xc:skyblue -fill green -draw "rectangle 0,400 512,512" assets/sample-base.png

# Create a mask (white areas will be edited)
convert -size 512x512 xc:black -fill white -draw "rectangle 0,0 512,200" assets/sample-mask.png
```

Or use any 512x512 or 1024x1024 PNG image as your base.

---

## Viewing Results

### Command Line

```bash
# List all eval runs
promptops eval list

# View specific run details
promptops eval show <runId>
```

### VS Code Extension

1. Open the project in VS Code with the PromptOps extension installed
2. Open the Command Palette (`Cmd+Shift+P`)
3. Run "PromptOps: Open Eval Results"
4. Select the run you want to view

The extension provides:
- **Summary view**: Pass/fail rates, duration, scores
- **Row details**: Expand each row to see input, output, and artifacts
- **Artifact preview**: Click images to view full size
- **Open in Explorer**: Right-click artifacts to open in Finder

---

## Artifact Management

### Artifact Structure

```
.promptops/artifacts/evals/<runId>/
├── rows/
│   ├── 0/
│   │   ├── output_audio_0.wav
│   │   └── output_image_0.png
│   ├── 1/
│   │   └── output_image_0.png
│   └── ...
└── metadata.json
```

### Artifact Metadata

Each artifact includes metadata:
```json
{
  "path": "rows/0/output_image_0.png",
  "mimeType": "image/png",
  "sizeBytes": 1756432,
  "format": "png",
  "width": 1024,
  "height": 1024,
  "sha256": "abc123..."
}
```

### Managing Artifacts

```bash
# List all artifacts
promptops artifact list

# Prune old artifacts (keep last 5 runs)
promptops artifact prune --keep-last 5

# Dry run to see what would be deleted
promptops artifact prune --keep-last 5 --dry-run
```

---

## Troubleshooting

### "buffer too small" Error (Realtime)

**Symptom**: `Error committing input audio buffer: buffer too small. Expected at least 100ms of audio`

**Cause**: The audio file is too short or not properly formatted.

**Solutions**:
1. Ensure audio files are at least 500ms long
2. Use PCM16 format at 24kHz sample rate
3. Generate sample audio:
   ```bash
   node assets/generate-sample-audio.js
   ```

### "Dataset not found" Error

**Solution**: Import the dataset first:
```bash
promptops dataset import datasets/audio-support.jsonl --name audio-support
```

### "Prompt not found" Error

**Solution**: Import the prompt first:
```bash
promptops prompt import prompts/support-agent.prompt
```

### Image Edit Fails with "No image provided"

**Cause**: The image path in the dataset doesn't exist or is incorrect.

**Solution**:
1. Check that `image_source` points to a valid path
2. Ensure the path is relative to the dataset file location
3. Verify the image exists: `ls -la assets/sample-base.png`

### WebSocket Connection Errors

**Cause**: Network issues or API key problems.

**Solutions**:
1. Verify API key: `echo $OPENAI_API_KEY`
2. Check you have Realtime API access (not all accounts do)
3. Try with debug logging: `DEBUG_REALTIME_AUDIO=1`

### Build Errors

If you encounter TypeScript errors after changes:

```bash
# Clean and rebuild
pnpm --filter @local-promptops/core run build
pnpm --filter @local-promptops/cli run build
```

---

## Complete Example Workflow

Here's a full workflow from scratch:

```bash
# 1. Navigate to project root
cd /path/to/local_langfuse

# 2. Build packages
pnpm --filter @local-promptops/core run build
pnpm --filter @local-promptops/cli run build

# 3. Navigate to examples
cd examples/multimedia-evals

# 4. Set up CLI alias
alias promptops="node ../../packages/cli/dist/index.js"

# 5. Set API key
export OPENAI_API_KEY=sk-your-key

# 6. Initialize project
promptops init

# 7. Import prompts
promptops prompt import prompts/support-agent.prompt
promptops prompt import prompts/image-generator.prompt
promptops prompt import prompts/image-editor.prompt

# 8. Import datasets
promptops dataset import datasets/audio-support.jsonl --name audio-support
promptops dataset import datasets/image-prompts.jsonl --name image-prompts
promptops dataset import datasets/image-edits.jsonl --name image-edits

# 9. Create sample images for edit testing (requires ImageMagick)
./assets/create-sample-images.sh

# 10. Run evaluations
promptops eval run evals/realtime-eval.yaml --verbose
promptops eval run evals/image-eval.yaml --verbose
promptops eval run evals/image-edit-eval.yaml --verbose

# 11. View results
promptops eval list
```

---

## Directory Structure Reference

```
multimedia-evals/
├── README.md                       # This guide
├── datasets/
│   ├── audio-support.jsonl         # Audio eval dataset
│   ├── image-prompts.jsonl         # Image generation dataset
│   └── image-edits.jsonl           # Image edit dataset
├── prompts/
│   ├── support-agent.prompt        # Audio support agent
│   ├── image-generator.prompt      # Image generation
│   └── image-editor.prompt         # Image editing
├── evals/
│   ├── realtime-eval.yaml          # Realtime audio eval
│   ├── image-eval.yaml             # Image generation eval
│   └── image-edit-eval.yaml        # Image edit eval
└── assets/
    ├── sample-audio.wav            # Sample audio (3 seconds)
    ├── generate-sample-audio.js    # Audio generation script
    ├── create-sample-images.sh     # Image generation script (shell/ImageMagick)
    ├── create-sample-images.js     # Image generation script (Node.js/canvas)
    ├── sample-base.png             # Base image for edits (generated)
    └── sample-mask.png             # Mask for targeted edits (generated)
```

---

## API Reference Quick Links

- [OpenAI Realtime API](https://platform.openai.com/docs/api-reference/realtime)
- [OpenAI Images API](https://platform.openai.com/docs/api-reference/images)
- [GPT-Image-1 Guide](https://platform.openai.com/docs/guides/images)
