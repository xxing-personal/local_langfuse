#!/usr/bin/env python3
"""
Setup script - initializes the database and imports all prompt versions.
"""

import os
import subprocess
import sys
from pathlib import Path


def run(cmd: str) -> None:
    """Run a shell command."""
    print(f"> {cmd}")
    try:
        subprocess.run(cmd, shell=True, check=True)
    except subprocess.CalledProcessError:
        # Continue on error for label commands
        pass


def main() -> None:
    """Set up the demo database."""
    print("\n🚀 Setting up PromptOps Python Demo...\n")
    print("=" * 50)

    # Paths
    project_root = Path(__file__).parent.parent
    prompts_dir = project_root.parent / "prompts"

    # Change to project directory
    os.chdir(project_root)

    # Create .promptops directory
    promptops_dir = project_root / ".promptops"
    promptops_dir.mkdir(exist_ok=True)

    # CLI path - use local CLI from monorepo
    cli_path = project_root.parent.parent / "packages" / "cli" / "dist" / "index.js"
    cli = f"node {cli_path}"

    # Initialize database
    print("📦 Initializing database...")
    run(f"{cli} init --force")

    # Import prompts in version order
    print("\n📝 Importing prompts...\n")

    prompts = ["greeting", "assistant", "summarizer"]

    for prompt in prompts:
        print(f"\n--- {prompt} ---")

        # Import v1, v2, v3 (per-prompt versioning structure)
        for version in [1, 2, 3]:
            prompt_file = prompts_dir / prompt / f"v{version}.prompt.md"
            if prompt_file.exists():
                run(f"{cli} prompt import {prompt_file}")

    # Import eval specs
    print("\n📊 Importing evals...\n")
    evals_dir = project_root.parent / "evals"
    run(f"{cli} eval import {evals_dir}/greeting-quality.eval.yaml")
    run(f"{cli} eval import {evals_dir}/summarizer-eval.eval.yaml")

    # Import datasets
    print("\n📁 Importing datasets...\n")
    datasets_dir = project_root.parent / "datasets"
    run(f"{cli} dataset import {datasets_dir}/greeting-inputs.jsonl")
    run(f"{cli} dataset import {datasets_dir}/summarizer-inputs.jsonl")

    # Set up labels
    print("\n🏷️  Setting up labels...\n")

    # Production: stable v2 (requires --force for protected label)
    run(f"{cli} label set greeting production 2 --force")
    run(f"{cli} label set assistant production 2 --force")
    run(f"{cli} label set summarizer production 2 --force")

    # Staging: testing v3
    run(f"{cli} label set greeting staging 3")
    run(f"{cli} label set assistant staging 3")
    run(f"{cli} label set summarizer staging 3")

    # Show results
    print("\n✅ Setup complete!\n")
    run(f"{cli} prompt list")
    print("")
    run(f"{cli} label list")

    print(
        f"""
🎉 Demo ready!

Try these commands:
  python -m src.demo           # Run with production prompts
  PROMPT_LABEL=staging python -m src.demo  # Run with staging prompts
  MODEL=gpt-4o python -m src.demo  # Run with GPT-4o
  python -m src.chat           # Interactive chat demo
  python -m src.summarize      # Text summarization demo
  python -m src.compare_versions  # Compare prompt versions
  python -m src.view_stats     # View run statistics

Run Ingestion:
  python -m src.export_runs    # Export runs to JSONL

Run Evals (YAML specs are read directly, not imported):
  {cli} eval run ../evals/greeting-quality.eval.yaml --sync
"""
    )


if __name__ == "__main__":
    main()
