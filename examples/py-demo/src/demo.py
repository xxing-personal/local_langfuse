#!/usr/bin/env python3
"""
Demo: Basic greeting prompt usage with real LLM calls

Shows how to:
- Get prompts by label
- Compile with variables
- Call LLM and get real responses
- Log runs for observability

Prerequisites:
- Set OPENAI_API_KEY or ANTHROPIC_API_KEY environment variable
- Run setup script to initialize database and import prompts
"""

import os
import time
from openai import OpenAI

from local_promptops import PromptManager, RunParams

DB_PATH = ".promptops/prompts.db"
LABEL = os.environ.get("PROMPT_LABEL", "production")
MODEL = os.environ.get("MODEL", "gpt-4o-mini")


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


def main() -> None:
    """Run the greeting demo with real LLM calls."""
    print(f"\n🚀 PromptOps Demo (label: {LABEL}, model: {MODEL})\n")
    print("=" * 50)

    # Create OpenAI client (reads OPENAI_API_KEY from env)
    client = OpenAI()
    print(f"Using OpenAI provider")

    with PromptManager(DB_PATH) as manager:
        # Get the greeting prompt
        prompt = manager.get_prompt("greeting", label=LABEL)
        print(f"\n📝 Prompt: {prompt.name} v{prompt.version_int}")
        print(f"   Type: {prompt.type}")
        print(f"   Config: {prompt.config}")

        # Test Case 1: Simple greeting
        print("\n--- Test 1: Simple Greeting ---")
        input1 = {"name": "Alice"}
        compiled1 = manager.compile(prompt, input1)
        print(f"Input: {input1}")
        print(f"Compiled prompt: {compiled1[:100]}...")

        start1 = time.time()
        response1 = client.chat.completions.create(
            model=MODEL,
            messages=[{"role": "user", "content": compiled1}],
            temperature=prompt.config.get("temperature", 0.7) if prompt.config else 0.7,
            max_tokens=prompt.config.get("max_tokens", 150) if prompt.config else 150,
        )
        latency1 = int((time.time() - start1) * 1000)

        output1 = response1.choices[0].message.content
        tokens_in1 = response1.usage.prompt_tokens
        tokens_out1 = response1.usage.completion_tokens

        print(f"Output: {output1}")
        print(f"Tokens: {response1.usage.total_tokens}, Latency: {latency1}ms")

        manager.log_run(
            RunParams(
                prompt_version_id=prompt.version_id,
                input=input1,
                output=output1,
                label_used=LABEL,
                latency_ms=latency1,
                tokens_in=tokens_in1,
                tokens_out=tokens_out1,
                cost_usd=estimate_cost(MODEL, tokens_in1, tokens_out1),
                metadata={"model": MODEL},
            )
        )

        # Test Case 2: With company
        print("\n--- Test 2: With Company ---")
        input2 = {"name": "Bob", "company": "Acme Corp"}
        compiled2 = manager.compile(prompt, input2)
        print(f"Input: {input2}")

        start2 = time.time()
        response2 = client.chat.completions.create(
            model=MODEL,
            messages=[{"role": "user", "content": compiled2}],
            temperature=prompt.config.get("temperature", 0.7) if prompt.config else 0.7,
            max_tokens=prompt.config.get("max_tokens", 150) if prompt.config else 150,
        )
        latency2 = int((time.time() - start2) * 1000)

        output2 = response2.choices[0].message.content
        tokens_in2 = response2.usage.prompt_tokens
        tokens_out2 = response2.usage.completion_tokens

        print(f"Output: {output2}")
        print(f"Tokens: {response2.usage.total_tokens}, Latency: {latency2}ms")

        manager.log_run(
            RunParams(
                prompt_version_id=prompt.version_id,
                input=input2,
                output=output2,
                label_used=LABEL,
                latency_ms=latency2,
                tokens_in=tokens_in2,
                tokens_out=tokens_out2,
                cost_usd=estimate_cost(MODEL, tokens_in2, tokens_out2),
                metadata={"model": MODEL},
            )
        )

        # Test Case 3: Full data (for v3)
        print("\n--- Test 3: Full Data ---")
        input3 = {
            "name": "Charlie",
            "company": "TechStartup",
            "role": "Engineer",
            "interests": ["AI/ML", "Python", "Open Source"],
        }
        compiled3 = manager.compile(prompt, input3)
        print(f"Input: {input3}")

        start3 = time.time()
        response3 = client.chat.completions.create(
            model=MODEL,
            messages=[{"role": "user", "content": compiled3}],
            temperature=prompt.config.get("temperature", 0.7) if prompt.config else 0.7,
            max_tokens=prompt.config.get("max_tokens", 200) if prompt.config else 200,
        )
        latency3 = int((time.time() - start3) * 1000)

        output3 = response3.choices[0].message.content
        tokens_in3 = response3.usage.prompt_tokens
        tokens_out3 = response3.usage.completion_tokens

        print(f"Output: {output3}")
        print(f"Tokens: {response3.usage.total_tokens}, Latency: {latency3}ms")

        manager.log_run(
            RunParams(
                prompt_version_id=prompt.version_id,
                input=input3,
                output=output3,
                label_used=LABEL,
                latency_ms=latency3,
                tokens_in=tokens_in3,
                tokens_out=tokens_out3,
                cost_usd=estimate_cost(MODEL, tokens_in3, tokens_out3),
                metadata={"model": MODEL, "test": True},
            )
        )

        print("\n" + "=" * 50)
        print("✅ Demo complete! Runs logged to database.")
        print("\nTry different configurations:")
        print("  python -m src.demo                           # production (v2) with gpt-4o-mini")
        print("  PROMPT_LABEL=staging python -m src.demo      # staging (v3)")
        print("  MODEL=gpt-4o python -m src.demo              # using GPT-4o")


if __name__ == "__main__":
    main()
