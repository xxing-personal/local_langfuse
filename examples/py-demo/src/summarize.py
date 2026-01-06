#!/usr/bin/env python3
"""
Demo: Summarizer prompt

Shows how to:
- Use text prompts with longer content
- Control output format with variables
- Pass conditional features
"""

import os

from local_promptops import PromptManager, RunParams

DB_PATH = ".promptops/prompts.db"
LABEL = os.environ.get("PROMPT_LABEL", "production")

SAMPLE_TEXT = """
Artificial Intelligence (AI) has transformed from a theoretical concept into a practical
technology that impacts nearly every industry. Machine learning, a subset of AI, enables
computers to learn from data without explicit programming. Deep learning, using neural
networks with many layers, has achieved remarkable results in image recognition, natural
language processing, and game playing.

The development of large language models (LLMs) like GPT-4 and Claude has opened new
possibilities for human-computer interaction. These models can understand context,
generate human-like text, and perform complex reasoning tasks. However, they also raise
important questions about bias, accuracy, and the nature of intelligence itself.

Companies are racing to integrate AI into their products and services. From chatbots to
recommendation systems, from autonomous vehicles to medical diagnosis, AI is becoming
ubiquitous. This rapid adoption brings both opportunities and challenges, including
concerns about job displacement, privacy, and the need for responsible AI development.

The future of AI likely involves continued advances in capabilities, improved efficiency,
and better alignment with human values. Researchers are working on making AI systems more
interpretable, more robust, and more beneficial to society as a whole.
""".strip()


def main() -> None:
    """Run the summarizer demo."""
    print(f"\n📄 Summarizer Demo (label: {LABEL})\n")
    print("=" * 50)

    with PromptManager(DB_PATH) as manager:
        prompt = manager.get_prompt("summarizer", label=LABEL)
        print(f"\n📝 Prompt: {prompt.name} v{prompt.version_int}")

        # Test 1: Basic summary
        print("\n--- Test 1: Basic Summary ---")
        basic = manager.compile(
            prompt,
            {"text": SAMPLE_TEXT, "length": "short"},
        )
        print('Input: { "text": "...", "length": "short" }')
        print("\nCompiled prompt:")
        print(basic)

        manager.log_run(
            RunParams(
                prompt_version_id=prompt.version_id,
                input={"text": "[article about AI]", "length": "short"},
                output=basic,
                label_used=LABEL,
                latency_ms=2,
            )
        )

        # Test 2: Focused summary (v2+)
        print("\n--- Test 2: Focused Summary ---")
        focused = manager.compile(
            prompt,
            {
                "text": SAMPLE_TEXT,
                "length": "medium",
                "focus": "business implications and opportunities",
            },
        )
        print('Input: { "text": "...", "length": "medium", "focus": "business implications" }')
        print("\nCompiled prompt:")
        print(focused)

        manager.log_run(
            RunParams(
                prompt_version_id=prompt.version_id,
                input={
                    "text": "[article about AI]",
                    "length": "medium",
                    "focus": "business implications",
                },
                output=focused,
                label_used=LABEL,
                latency_ms=2,
            )
        )

        # Test 3: Full featured (v3)
        print("\n--- Test 3: Full Featured Summary ---")
        full = manager.compile(
            prompt,
            {
                "text": SAMPLE_TEXT,
                "length": "comprehensive",
                "audience": "business executives",
                "focus": "strategic implications",
                "bullet_points": True,
                "include_quotes": True,
            },
        )
        print('Input: { "text": "...", "audience": "executives", "bullet_points": true, ... }')
        print("\nCompiled prompt:")
        print(full)

        manager.log_run(
            RunParams(
                prompt_version_id=prompt.version_id,
                input={
                    "text": "[article about AI]",
                    "length": "comprehensive",
                    "audience": "business executives",
                    "bullet_points": True,
                },
                output=full,
                label_used=LABEL,
                latency_ms=3,
                metadata={"content_length": len(SAMPLE_TEXT)},
            )
        )

        print("\n" + "=" * 50)
        print("✅ Summarizer demo complete!")
        print("\nNotice how different prompt versions produce different output formats.")


if __name__ == "__main__":
    main()
