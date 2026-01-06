#!/usr/bin/env python3
"""
Demo: Compare prompt versions

Shows how to:
- Fetch different versions of the same prompt
- Compare outputs side by side
- Understand version evolution
"""

from local_promptops import PromptManager

DB_PATH = ".promptops/prompts.db"


def main() -> None:
    """Compare prompt versions."""
    print("\n🔍 Compare Prompt Versions\n")
    print("=" * 60)

    with PromptManager(DB_PATH) as manager:
        # Test data
        test_data = {
            "name": "Alice",
            "company": "TechCorp",
            "role": "Product Manager",
            "interests": ["AI Strategy", "User Research", "Data Analytics"],
        }

        print("\n📊 Test Data:")
        print(f"  {test_data}")

        # Compare all three versions of greeting
        print("\n" + "─" * 60)
        print("GREETING PROMPT - Version Comparison")
        print("─" * 60)

        for version in range(1, 4):
            try:
                prompt = manager.get_prompt("greeting", version=version)
                compiled = manager.compile(prompt, test_data)

                print(f"\n📌 Version {version}:")
                print(f"   Temperature: {prompt.config.get('temperature', 'default')}")
                print("\n   Output:")
                print("   " + "-" * 40)
                for line in str(compiled).split("\n"):
                    print(f"   {line}")
                print("   " + "-" * 40)
            except ValueError:
                print(f"\n📌 Version {version}: Not found")

        # Compare assistant versions
        print("\n" + "─" * 60)
        print("ASSISTANT PROMPT - Version Comparison")
        print("─" * 60)

        assistant_config = {
            "persona": "a technical advisor",
            "tone": "professional",
            "style": "concise",
            "format": "bullet points",
            "capabilities": ["Code review", "Architecture advice", "Performance tuning"],
            "constraints": ["Keep responses under 200 words"],
        }

        for version in range(1, 4):
            try:
                prompt = manager.get_prompt("assistant", version=version)
                compiled = manager.compile(prompt, assistant_config)

                print(f"\n📌 Version {version}:")
                print(f"   Type: {prompt.type}")
                print("\n   System Message:")
                print("   " + "-" * 40)

                if isinstance(compiled, list):
                    content = compiled[0].get("content", "N/A")
                else:
                    content = str(compiled)

                for line in content.split("\n"):
                    print(f"   {line}")
                print("   " + "-" * 40)
            except ValueError:
                print(f"\n📌 Version {version}: Not found")

        print("\n" + "=" * 60)
        print("✅ Comparison complete!")
        print("\nKey observations:")
        print("  • v1: Simple, basic functionality")
        print("  • v2: Added conditional logic and customization")
        print("  • v3: Full-featured with loops and advanced formatting")


if __name__ == "__main__":
    main()
