"""Prompt file parser supporting both Markdown and YAML formats."""

import yaml
import re
from typing import Tuple, Dict, Any, List, Optional


def parse_prompt_file(content: str, file_path: Optional[str] = None) -> Tuple[Dict[str, Any], str]:
    """
    Parse a prompt file with YAML frontmatter. Returns (metadata, content).
    
    Supports .prompt.md format:
    ---
    name: greeting
    type: text
    ---
    Hello {{name}}!
    """
    match = re.match(r"^---\n(.*?)\n---\n(.*)$", content, re.DOTALL)
    if not match:
        raise ValueError("Invalid prompt file format: missing frontmatter")
    yaml_str = match.group(1)
    template_content = match.group(2)
    metadata = yaml.safe_load(yaml_str)
    return metadata, template_content


def parse_yaml_prompts_file(content: str) -> Dict[str, Dict[str, Any]]:
    """
    Parse a YAML file containing multiple prompts.
    
    Format:
    prompt_name:
      system: |
        You are a helpful assistant.
      user: |
        Hello {{name}}!
      description: Optional description
      type: chat  # optional, defaults to 'chat' if system/user present
    
    another_prompt:
      system: |
        System message here.
      user: |
        User message here.
    
    Returns dict of prompt_name -> {system, user, description, type, messages}
    """
    data = yaml.safe_load(content)
    
    if not isinstance(data, dict):
        raise ValueError("YAML file must contain a dictionary of prompts")
    
    prompts = {}
    for name, prompt_data in data.items():
        if not isinstance(prompt_data, dict):
            raise ValueError(f"Prompt '{name}' must be a dictionary")
        
        # Extract fields
        system = prompt_data.get("system", "").strip()
        user = prompt_data.get("user", "").strip()
        assistant = prompt_data.get("assistant", "").strip()
        description = prompt_data.get("description", "")
        prompt_type = prompt_data.get("type", "chat" if system or user else "text")
        
        # Build messages list for chat prompts
        messages = []
        if system:
            messages.append({"role": "system", "content": system})
        if user:
            messages.append({"role": "user", "content": user})
        if assistant:
            messages.append({"role": "assistant", "content": assistant})
        
        # Build content string (for storage)
        if prompt_type == "chat":
            content_parts = []
            if system:
                content_parts.append(f"## system\n{system}")
            if user:
                content_parts.append(f"## user\n{user}")
            if assistant:
                content_parts.append(f"## assistant\n{assistant}")
            content = "\n\n".join(content_parts)
        else:
            # Text prompt - use user as content
            content = user or system
        
        prompts[name] = {
            "name": name,
            "type": prompt_type,
            "description": description,
            "system": system,
            "user": user,
            "assistant": assistant,
            "messages": messages,
            "content": content,
        }
    
    return prompts


def list_prompts_in_file(file_path: str) -> List[str]:
    """
    List all prompt names in a file (YAML or MD).
    
    For YAML files: returns all top-level keys
    For MD files: returns the 'name' from frontmatter
    """
    with open(file_path, "r", encoding="utf-8") as f:
        content = f.read()
    
    if file_path.endswith(".yaml") or file_path.endswith(".yml"):
        prompts = parse_yaml_prompts_file(content)
        return list(prompts.keys())
    else:
        # MD file - single prompt
        meta, _ = parse_prompt_file(content)
        name = meta.get("name")
        return [name] if name else []


def parse_prompt_from_file(
    file_path: str, 
    prompt_name: Optional[str] = None
) -> Tuple[Dict[str, Any], str]:
    """
    Parse a specific prompt from a file.
    
    Args:
        file_path: Path to .prompt.md or .yaml file
        prompt_name: For YAML files, which prompt to extract. 
                     For MD files, this is ignored.
    
    Returns:
        (metadata, content) tuple
    """
    with open(file_path, "r", encoding="utf-8") as f:
        content = f.read()
    
    if file_path.endswith(".yaml") or file_path.endswith(".yml"):
        prompts = parse_yaml_prompts_file(content)
        
        if not prompts:
            raise ValueError("No prompts found in YAML file")
        
        if prompt_name:
            if prompt_name not in prompts:
                available = ", ".join(prompts.keys())
                raise ValueError(f"Prompt '{prompt_name}' not found. Available: {available}")
            prompt = prompts[prompt_name]
        else:
            # If only one prompt, use it; otherwise require specification
            if len(prompts) == 1:
                prompt = list(prompts.values())[0]
            else:
                available = ", ".join(prompts.keys())
                raise ValueError(f"Multiple prompts in file. Specify one with --prompt: {available}")
        
        metadata = {
            "name": prompt["name"],
            "type": prompt["type"],
            "description": prompt["description"],
        }
        return metadata, prompt["content"]
    
    else:
        # MD file
        return parse_prompt_file(content)
