#!/usr/bin/env python3
"""
Example: Complete Prompt Workflow

Demonstrates the full prompt management workflow:
1. Import prompts from YAML file
2. Add new versions with messages
3. Set labels (production, staging, eval)
4. List versions
5. Compare with diff
6. Get prompt by label

Prerequisites:
    pip install local-promptops

Usage:
    cd examples
    promptops init
    python py-demo/scripts/prompt_workflow.py
"""

import subprocess
import os

# Change to examples directory
os.chdir(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))


def run_cmd(cmd: str, show_output: bool = True) -> str:
    """Run a shell command and return output."""
    print(f"\n$ {cmd}")
    result = subprocess.run(cmd, shell=True, capture_output=True, text=True)
    output = result.stdout + result.stderr
    if show_output and output.strip():
        print(output)
    return output


def main():
    print("=" * 60)
    print("Prompt Workflow Demo")
    print("=" * 60)
    
    # 1. List prompts in YAML file
    print("\n📁 Step 1: List prompts in YAML file")
    run_cmd("promptops prompt list-file prompts/qa/v1.yaml")
    
    # 2. Import prompts from YAML
    print("\n📥 Step 2: Import prompts from YAML")
    run_cmd("promptops prompt import prompts/qa/v1.yaml --prompt general_qa")
    run_cmd("promptops prompt import prompts/qa/v1.yaml --prompt technical_qa")
    
    # 3. Add a new version with message
    print("\n➕ Step 3: Add new version with message")
    run_cmd('promptops prompt add -f prompts/qa/v1.yaml -p interview_qa -m "Added interview prep prompt"')
    
    # 4. List all prompts
    print("\n📋 Step 4: List all prompts")
    run_cmd("promptops prompt list")
    
    # 5. Set labels
    print("\n🏷️  Step 5: Set labels")
    run_cmd("promptops prompt label general_qa production")
    run_cmd("promptops prompt label technical_qa staging")
    run_cmd("promptops prompt label interview_qa eval")  # Special eval label
    
    # 6. List versions with labels
    print("\n📊 Step 6: List versions with labels")
    run_cmd("promptops prompt versions general_qa")
    
    # 7. Get prompt by label
    print("\n🔍 Step 7: Get prompt by label")
    run_cmd("promptops prompt get general_qa production")
    
    # 8. Show prompt with label
    print("\n📖 Step 8: Show prompt with specific label")
    run_cmd("promptops prompt show technical_qa --label staging")
    
    # 9. Diff file vs database
    print("\n🔄 Step 9: Diff file vs database")
    run_cmd("promptops prompt diff -f prompts/qa/v1.yaml -p general_qa")
    
    print("\n" + "=" * 60)
    print("✅ Workflow Complete!")
    print("=" * 60)
    print("""
Next steps:
  • Run evaluation: promptops eval run evals/vertexai-quality.eval.yaml
  • Start API server: promptops serve
  • Use in Python:
    
    from local_promptops import PromptManager
    
    with PromptManager(".promptops/prompts.db") as manager:
        prompt = manager.get_prompt("general_qa", label="production")
        result = manager.compile(prompt, {"question": "What is AI?"})
        print(result)
""")


if __name__ == "__main__":
    main()

