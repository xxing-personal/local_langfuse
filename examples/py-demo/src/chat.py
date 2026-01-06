#!/usr/bin/env python3
"""
Demo: Chat assistant prompt

Shows how to:
- Use chat prompts (type: chat)
- Configure system messages with variables
- Handle message arrays
"""

import os

from local_promptops import PromptManager, RunParams

DB_PATH = ".promptops/prompts.db"
LABEL = os.environ.get("PROMPT_LABEL", "production")


def main() -> None:
    """Run the chat assistant demo."""
    print(f"\n💬 Chat Assistant Demo (label: {LABEL})\n")
    print("=" * 50)

    with PromptManager(DB_PATH) as manager:
        prompt = manager.get_prompt("assistant", label=LABEL)
        print(f"\n📝 Prompt: {prompt.name} v{prompt.version_int}")

        # Configure the assistant
        config = {
            "persona": "a senior software engineer",
            "tone": "professional but friendly",
            "style": "detailed and thorough",
            "format": "use code examples when relevant",
            "capabilities": [
                "Code review and optimization",
                "Architecture design",
                "Debugging assistance",
                "Best practices guidance",
            ],
            "constraints": [
                "Never provide insecure code examples",
                "Always explain the reasoning",
            ],
        }

        # Compile the system message
        system_messages = manager.compile(prompt, config)

        print("\n--- System Message ---")
        if isinstance(system_messages, list) and len(system_messages) > 0:
            print(system_messages[0]["content"])
        else:
            print(system_messages)

        # Simulate a conversation
        print("\n--- Conversation ---")
        print("🤖 [system]:")
        if isinstance(system_messages, list):
            content = system_messages[0]["content"]
            print(f"   {content[:100]}{'...' if len(content) > 100 else ''}")
        print("\n👤 [user]:")
        print("   How should I structure a Python monorepo?")

        # Log the run
        manager.log_run(
            RunParams(
                prompt_version_id=prompt.version_id,
                input=config,
                output=system_messages[0]["content"] if isinstance(system_messages, list) else system_messages,
                label_used=LABEL,
                latency_ms=3,
                metadata={"demo": "chat"},
            )
        )

        print("\n" + "=" * 50)
        print("✅ Chat demo complete!")
        print("\nThe compiled system message would be sent to your LLM API.")
        print("In production, you would add the user message and get a response.")


if __name__ == "__main__":
    main()
