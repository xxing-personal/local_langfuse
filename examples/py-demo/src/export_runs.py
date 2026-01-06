#!/usr/bin/env python3
"""
Export Runs to JSONL

Demonstrates how a web app or backend would:
1. Call an LLM with prompts
2. Export runs to JSONL format for later import

Use case: Production apps that can't write directly to the PromptOps database
can export runs to JSONL, then import via CLI or Extension.

Prerequisites:
- Set OPENAI_API_KEY environment variable
"""

import json
import os
import time
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any

from openai import OpenAI

OUTPUT_FILE = os.environ.get("OUTPUT_FILE", "../runs/exported-runs-py.jsonl")
MODEL = os.environ.get("MODEL", "gpt-4o-mini")


def generate_id() -> str:
    """Generate a random 16-character hex ID."""
    return uuid.uuid4().hex[:16]


def estimate_cost(model: str, tokens_in: int, tokens_out: int) -> float:
    """Estimate cost per 1K tokens (simplified pricing)."""
    pricing = {
        "gpt-4o-mini": {"input": 0.00015, "output": 0.0006},
        "gpt-4o": {"input": 0.005, "output": 0.015},
        "gpt-4-turbo": {"input": 0.01, "output": 0.03},
        "gpt-3.5-turbo": {"input": 0.0005, "output": 0.0015},
    }
    p = pricing.get(model, {"input": 0.001, "output": 0.002})
    return (tokens_in * p["input"] + tokens_out * p["output"]) / 1000


def export_run_to_jsonl(run: dict[str, Any], file_path: str) -> None:
    """Append a run record to a JSONL file."""
    Path(file_path).parent.mkdir(parents=True, exist_ok=True)
    with open(file_path, "a") as f:
        f.write(json.dumps(run) + "\n")


def main() -> None:
    """Export runs to JSONL with real LLM calls."""
    print(f"\n📤 Export Runs Demo (model: {MODEL})\n")
    print("=" * 50)
    print(f"Output file: {OUTPUT_FILE}\n")

    # Clear existing file
    Path(OUTPUT_FILE).parent.mkdir(parents=True, exist_ok=True)
    Path(OUTPUT_FILE).write_text("")

    # Create OpenAI client
    client = OpenAI()
    print("Using OpenAI provider\n")

    # Test cases simulating production usage
    test_cases = [
        {"name": "Alice"},
        {"name": "Bob", "company": "Acme Corp"},
        {"name": "Carol", "role": "Engineer"},
        {"name": "David", "company": "TechStart", "interests": ["AI", "ML"]},
        {"name": "Eve", "company": "DataCo", "role": "Data Scientist", "interests": ["NLP", "LLMs"]},
    ]

    success_count = 0
    error_count = 0

    for input_vars in test_cases:
        # Build a simple prompt
        prompt_text = f"Write a brief, friendly greeting for {input_vars['name']}"
        if "company" in input_vars:
            prompt_text += f" who works at {input_vars['company']}"
        if "role" in input_vars:
            prompt_text += f" as a {input_vars['role']}"
        if "interests" in input_vars:
            prompt_text += f". They're interested in: {', '.join(input_vars['interests'])}"
        prompt_text += ". Keep it under 50 words."

        started_at = datetime.utcnow().isoformat() + "Z"
        start = time.time()

        try:
            response = client.chat.completions.create(
                model=MODEL,
                messages=[{"role": "user", "content": prompt_text}],
                temperature=0.7,
                max_tokens=100,
            )

            latency_ms = int((time.time() - start) * 1000)
            finished_at = datetime.utcnow().isoformat() + "Z"
            tokens_in = response.usage.prompt_tokens
            tokens_out = response.usage.completion_tokens
            output = response.choices[0].message.content

            run_record = {
                "id": generate_id(),
                "kind": "app",
                "prompt": {"name": "greeting", "ref": "production"},
                "input": input_vars,
                "output": output,
                "started_at": started_at,
                "finished_at": finished_at,
                "latency_ms": latency_ms,
                "tokens_in": tokens_in,
                "tokens_out": tokens_out,
                "cost_usd": estimate_cost(MODEL, tokens_in, tokens_out),
                "status": "ok",
                "metadata": {
                    "model": MODEL,
                    "source": "export-runs-py-demo",
                    "environment": "development",
                },
            }

            export_run_to_jsonl(run_record, OUTPUT_FILE)
            success_count += 1

            print(f"✓ {input_vars['name']}: \"{output[:50]}...\" ({latency_ms}ms)")

        except Exception as e:
            latency_ms = int((time.time() - start) * 1000)

            run_record = {
                "id": generate_id(),
                "kind": "app",
                "prompt": {"name": "greeting", "ref": "production"},
                "input": input_vars,
                "started_at": started_at,
                "latency_ms": latency_ms,
                "status": "error",
                "error": str(e),
                "metadata": {
                    "model": MODEL,
                    "source": "export-runs-py-demo",
                },
            }

            export_run_to_jsonl(run_record, OUTPUT_FILE)
            error_count += 1

            print(f"✗ {input_vars['name']}: Error - {e}")

    print("\n" + "=" * 50)
    print(f"\n✅ Export complete!")
    print(f"   Success: {success_count}")
    print(f"   Errors: {error_count}")
    print(f"   Output: {OUTPUT_FILE}")

    print("\n📥 To import into PromptOps:")
    print(f"   promptops runs preview {OUTPUT_FILE}")
    print(f"   promptops runs import {OUTPUT_FILE}")
    print("\nOr use VS Code Extension:")
    print("   1. Click import icon in Runs view")
    print("   2. Select the JSONL file")
    print("   3. Review and import selected runs")


if __name__ == "__main__":
    main()
