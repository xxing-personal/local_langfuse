#!/usr/bin/env python3
"""
Setup script for multimedia-evals example.
Initializes the database, generates TTS audio, and imports prompts, datasets, and eval specs.

Prerequisites:
  - OPENAI_API_KEY environment variable set
  - CLI built (pnpm run build:cli from repo root)
"""

import os
import subprocess
import sys
from pathlib import Path


def run(cmd: str, ignore_error: bool = False) -> bool:
    """Run a shell command."""
    print(f"> {cmd}")
    try:
        subprocess.run(cmd, shell=True, check=True)
        return True
    except subprocess.CalledProcessError:
        if not ignore_error:
            print(f"  (command failed, continuing...)")
        return False


def generate_images(assets_dir: Path) -> None:
    """Generate sample images with proper alpha channel for masks."""
    try:
        from PIL import Image
    except ImportError:
        print("   ⚠️  Pillow not installed, skipping image generation")
        print("   Run: pip install pillow")
        return

    images_dir = assets_dir / "images"
    images_dir.mkdir(parents=True, exist_ok=True)

    width, height = 100, 100

    # Create sample base image (gradient)
    base = Image.new('RGB', (width, height))
    pixels = base.load()
    for y in range(height):
        for x in range(width):
            r = int(100 + x * 1.5)
            g = int(150 + y * 0.5)
            b = int(200 - x * 0.5)
            pixels[x, y] = (r, g, b)
    base.save(images_dir / "sample-base.png")
    print("   ✓ Created sample-base.png (100x100 gradient)")

    # Create sample mask with alpha channel (transparent center)
    mask = Image.new('RGBA', (width, height), (255, 255, 255, 255))
    pixels = mask.load()
    for y in range(20, 80):
        for x in range(20, 80):
            pixels[x, y] = (0, 0, 0, 0)
    mask.save(images_dir / "sample-mask.png")
    print("   ✓ Created sample-mask.png (RGBA with transparent center)")


def main() -> None:
    """Set up the multimedia-evals demo database."""
    print("\n🎬 Setting up Multimedia Evals Demo...\n")
    print("=" * 50)

    # Paths
    project_root = Path(__file__).parent.parent
    prompts_dir = project_root / "prompts"
    datasets_dir = project_root / "datasets"
    evals_dir = project_root / "evals"
    assets_dir = project_root / ".promptops" / "assets"

    # Change to project directory
    os.chdir(project_root)

    # CLI path - use local CLI from monorepo
    cli_path = project_root.parent.parent / "packages" / "cli" / "dist" / "index.js"

    if not cli_path.exists():
        print("❌ CLI not built. Run 'pnpm run build:cli' from repo root first.")
        sys.exit(1)

    cli = f"node {cli_path}"

    # Check for API key
    skip_tts = False
    if not os.environ.get("OPENAI_API_KEY"):
        print("⚠️  OPENAI_API_KEY not set. TTS audio generation will be skipped.")
        print("   Set it to generate real audio: export OPENAI_API_KEY=your-key\n")
        skip_tts = True

    # Create asset directories
    print("📂 Creating asset directories...")
    (assets_dir / "audio").mkdir(parents=True, exist_ok=True)
    (assets_dir / "images").mkdir(parents=True, exist_ok=True)

    # Generate TTS audio files
    if not skip_tts:
        print("\n🎤 Generating TTS audio files...")
        tts_script = project_root / "scripts" / "generate-tts-audio.js"
        if tts_script.exists():
            run(f"node {tts_script}")
        else:
            print("   ⚠️  TTS script not found, skipping audio generation")
    else:
        # Copy placeholder if available
        placeholder = project_root / "assets" / "sample-audio.wav"
        if placeholder.exists():
            import shutil
            shutil.copy(placeholder, assets_dir / "audio" / "sample-audio.wav")
            print("   ✓ Copied placeholder audio (set OPENAI_API_KEY for real TTS)")

    # Generate sample images
    print("\n🖼️  Generating sample images...")
    generate_images(assets_dir)

    # Initialize database
    print("\n📦 Initializing database...")
    run(f"{cli} init --force")

    # Import prompts
    print("\n📝 Importing prompts...")
    for prompt_file in sorted(prompts_dir.glob("*.prompt")):
        run(f"{cli} prompt import {prompt_file}")

    # Import datasets
    print("\n📁 Importing datasets...")
    for dataset_file in sorted(datasets_dir.glob("*.jsonl")):
        run(f"{cli} dataset import {dataset_file}")

    # Import eval specs
    print("\n📊 Importing eval specs...")
    for eval_file in sorted(evals_dir.glob("*.yaml")):
        run(f"{cli} eval import {eval_file}", ignore_error=True)

    # Set up labels
    print("\n🏷️  Setting up labels...")
    for prompt in ["support-agent", "image-generator", "image-editor"]:
        run(f"{cli} label set {prompt} latest 1", ignore_error=True)

    # Show results
    print("\n✅ Setup complete!\n")
    run(f"{cli} prompt list")
    print("")
    run(f"{cli} dataset list")

    print(f"""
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
  {cli} eval run realtime-eval --model gpt-4o-realtime-preview

  # Image generation eval
  {cli} eval run image-gen-eval --model gpt-image-1

  # Image editing eval
  {cli} eval run image-edit-eval --model gpt-image-1

Regenerate TTS Audio:
  node scripts/generate-tts-audio.js
""")


if __name__ == "__main__":
    main()
