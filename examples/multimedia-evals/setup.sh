#!/bin/bash
#
# Setup script for multimedia-evals example
# Initializes the database, generates TTS audio, and imports prompts, datasets, and eval specs.
#
# Prerequisites:
#   - OPENAI_API_KEY environment variable set
#   - CLI built (pnpm run build:cli from repo root)
#

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

# CLI path - use local CLI from monorepo
CLI="node ../../packages/cli/dist/index.js"

echo ""
echo "🎬 Setting up Multimedia Evals Demo..."
echo "========================================"
echo ""

# Check prerequisites
if [ ! -f "../../packages/cli/dist/index.js" ]; then
    echo "❌ CLI not built. Run 'pnpm run build:cli' from repo root first."
    exit 1
fi

if [ -z "$OPENAI_API_KEY" ]; then
    echo "⚠️  OPENAI_API_KEY not set. TTS audio generation will be skipped."
    echo "   Set it to generate real audio: export OPENAI_API_KEY=your-key"
    echo ""
    SKIP_TTS=true
fi

# Create .promptops directory structure
echo "📂 Creating asset directories..."
mkdir -p .promptops/assets/audio
mkdir -p .promptops/assets/images

# Generate TTS audio files
if [ "$SKIP_TTS" != "true" ]; then
    echo ""
    echo "🎤 Generating TTS audio files..."
    node scripts/generate-tts-audio.js
else
    # Copy placeholder audio if TTS is skipped
    if [ -f "assets/sample-audio.wav" ]; then
        cp assets/sample-audio.wav .promptops/assets/audio/
        echo "   ✓ Copied placeholder audio (set OPENAI_API_KEY for real TTS)"
    fi
fi

# Generate sample images with proper alpha channel for masks
echo ""
echo "🖼️  Generating sample images..."

# Create Python venv if needed and generate images
if command -v python3 &> /dev/null; then
    # Create venv if it doesn't exist
    if [ ! -d ".venv" ]; then
        python3 -m venv .venv
        .venv/bin/pip install pillow --quiet
    fi

    .venv/bin/python << 'PYTHON_SCRIPT'
from PIL import Image
import os

assets_dir = '.promptops/assets/images'
os.makedirs(assets_dir, exist_ok=True)

# Create sample base image (100x100 gradient)
width, height = 100, 100
base = Image.new('RGB', (width, height))
pixels = base.load()
for y in range(height):
    for x in range(width):
        # Create a gradient pattern
        r = int(100 + x * 1.5)
        g = int(150 + y * 0.5)
        b = int(200 - x * 0.5)
        pixels[x, y] = (r, g, b)
base.save(f'{assets_dir}/sample-base.png')
print('   ✓ Created sample-base.png (100x100 gradient)')

# Create sample mask with alpha channel (transparent center)
mask = Image.new('RGBA', (width, height), (255, 255, 255, 255))
pixels = mask.load()
for y in range(20, 80):
    for x in range(20, 80):
        pixels[x, y] = (0, 0, 0, 0)  # Transparent center
mask.save(f'{assets_dir}/sample-mask.png')
print('   ✓ Created sample-mask.png (RGBA with transparent center)')
PYTHON_SCRIPT
else
    echo "   ⚠️  Python3 not found, skipping image generation"
fi

# Initialize database
echo ""
echo "📦 Initializing database..."
$CLI init --force

# Import prompts
echo ""
echo "📝 Importing prompts..."
for prompt in prompts/*.prompt; do
    [ -f "$prompt" ] && $CLI prompt import "$prompt"
done

# Import datasets
echo ""
echo "📁 Importing datasets..."
for dataset in datasets/*.jsonl; do
    [ -f "$dataset" ] && $CLI dataset import "$dataset"
done

# Import eval specs
echo ""
echo "📊 Importing eval specs..."
for spec in evals/*.yaml; do
    [ -f "$spec" ] && $CLI eval import "$spec" 2>/dev/null || true
done

# Set up labels
echo ""
echo "🏷️  Setting up labels..."
$CLI label set support-agent latest 1 2>/dev/null || true
$CLI label set image-generator latest 1 2>/dev/null || true
$CLI label set image-editor latest 1 2>/dev/null || true

# Show results
echo ""
echo "✅ Setup complete!"
echo ""
$CLI prompt list
echo ""
$CLI dataset list
echo ""

cat << 'EOF'
🎉 Multimedia Evals Demo Ready!

Asset Structure:
  .promptops/
  ├── prompts.db
  └── assets/
      ├── audio/
      │   ├── order-status.wav      (TTS: customer order inquiry)
      │   ├── refund-request.wav    (TTS: refund request)
      │   └── technical-support.wav (TTS: login issue)
      └── images/
          ├── sample-base.png       (100x100 gradient)
          └── sample-mask.png       (RGBA with transparent center)

Run Evals:
  # Realtime audio eval (requires OpenAI Realtime API access)
  node ../../packages/cli/dist/index.js eval run realtime-eval --model gpt-4o-realtime-preview

  # Image generation eval
  node ../../packages/cli/dist/index.js eval run image-gen-eval --model gpt-image-1

  # Image editing eval
  node ../../packages/cli/dist/index.js eval run image-edit-eval --model gpt-image-1

Regenerate TTS Audio:
  node scripts/generate-tts-audio.js

EOF
