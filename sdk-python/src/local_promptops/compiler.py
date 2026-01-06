"""Template compilation for prompts."""

import json
import re
from typing import Any

from .types import Message


def compile_template(template: str, variables: dict[str, Any], *, strict: bool = True) -> str:
    """
    Compile a template string with variable substitution.

    Supports:
    - {{variable}} - Simple variable substitution
    - {{variable.path}} - Nested property access
    - {{#if condition}}...{{/if}} - Conditionals
    - {{#each items}}...{{/each}} - Loops

    Args:
        template: The template string
        variables: Dictionary of variables to substitute
        strict: If True, raise error on missing variables

    Returns:
        The compiled string
    """
    # Process conditionals first
    template = _process_conditionals(template, variables)

    # Process loops
    template = _process_loops(template, variables)

    # Process simple variable substitutions
    template = _process_variables(template, variables, strict=strict)

    return template


def compile_chat(
    messages: list[Message], variables: dict[str, Any], *, strict: bool = True
) -> list[Message]:
    """
    Compile a list of chat messages with variable substitution.

    Args:
        messages: List of chat messages
        variables: Dictionary of variables to substitute
        strict: If True, raise error on missing variables

    Returns:
        List of compiled messages
    """
    return [
        Message(role=msg["role"], content=compile_template(msg["content"], variables, strict=strict))
        for msg in messages
    ]


def extract_variables(template: str) -> list[str]:
    """
    Extract variable names from a template.

    Args:
        template: The template string

    Returns:
        List of variable names
    """
    variables: set[str] = set()

    # Match simple variables: {{variable}} or {{variable.path}}
    for match in re.finditer(r"\{\{\s*([a-zA-Z_][a-zA-Z0-9_.]*)\s*\}\}", template):
        var_name = match.group(1).split(".")[0]
        variables.add(var_name)

    # Match conditionals: {{#if variable}}
    for match in re.finditer(r"\{\{\s*#(?:if|unless)\s+([a-zA-Z_][a-zA-Z0-9_.]*)\s*\}\}", template):
        var_name = match.group(1).split(".")[0]
        variables.add(var_name)

    # Match loops: {{#each variable}}
    for match in re.finditer(r"\{\{\s*#each\s+([a-zA-Z_][a-zA-Z0-9_.]*)\s*\}\}", template):
        var_name = match.group(1).split(".")[0]
        variables.add(var_name)

    return sorted(variables)


def _get_nested_value(obj: Any, path: str) -> Any:
    """Get a nested value from an object using dot notation."""
    parts = path.split(".")
    current = obj

    for part in parts:
        if isinstance(current, dict):
            if part not in current:
                return None
            current = current[part]
        elif hasattr(current, part):
            current = getattr(current, part)
        else:
            return None

    return current


def _process_variables(template: str, variables: dict[str, Any], *, strict: bool) -> str:
    """Process simple variable substitutions."""

    def replace_var(match: re.Match[str]) -> str:
        var_path = match.group(1).strip()
        value = _get_nested_value(variables, var_path)

        if value is None:
            if strict:
                raise ValueError(f"Variable '{var_path}' not found")
            return match.group(0)

        if isinstance(value, (dict, list)):
            return json.dumps(value)
        return str(value)

    return re.sub(r"\{\{\s*([a-zA-Z_][a-zA-Z0-9_.]*)\s*\}\}", replace_var, template)


def _process_conditionals(template: str, variables: dict[str, Any]) -> str:
    """Process conditional blocks."""
    # Pattern for {{#if condition}}...{{else}}...{{/if}}
    if_pattern = re.compile(
        r"\{\{\s*#if\s+([a-zA-Z_][a-zA-Z0-9_.]*)\s*\}\}"
        r"(.*?)"
        r"(?:\{\{\s*else\s*\}\}(.*?))?"
        r"\{\{\s*/if\s*\}\}",
        re.DOTALL,
    )

    def replace_if(match: re.Match[str]) -> str:
        condition_path = match.group(1)
        if_content = match.group(2)
        else_content = match.group(3) or ""

        value = _get_nested_value(variables, condition_path)
        if value:
            return if_content
        return else_content

    template = if_pattern.sub(replace_if, template)

    # Pattern for {{#unless condition}}...{{/unless}}
    unless_pattern = re.compile(
        r"\{\{\s*#unless\s+([a-zA-Z_][a-zA-Z0-9_.]*)\s*\}\}"
        r"(.*?)"
        r"\{\{\s*/unless\s*\}\}",
        re.DOTALL,
    )

    def replace_unless(match: re.Match[str]) -> str:
        condition_path = match.group(1)
        content = match.group(2)

        value = _get_nested_value(variables, condition_path)
        if not value:
            return content
        return ""

    return unless_pattern.sub(replace_unless, template)


def _process_loops(template: str, variables: dict[str, Any]) -> str:
    """Process loop blocks."""
    # Pattern for {{#each items}}...{{/each}} or {{#each items as |item|}}...{{/each}}
    each_pattern = re.compile(
        r"\{\{\s*#each\s+([a-zA-Z_][a-zA-Z0-9_.]*)"
        r"(?:\s+as\s+\|([a-zA-Z_][a-zA-Z0-9_]*)\|)?\s*\}\}"
        r"(.*?)"
        r"\{\{\s*/each\s*\}\}",
        re.DOTALL,
    )

    def replace_each(match: re.Match[str]) -> str:
        array_path = match.group(1)
        item_name = match.group(2) or "this"
        content = match.group(3)

        items = _get_nested_value(variables, array_path)
        if not items or not isinstance(items, (list, tuple)):
            return ""

        result = []
        for i, item in enumerate(items):
            # Create context with item, @index, @first, @last
            item_vars = {
                **variables,
                item_name: item,
                "@index": i,
                "@first": i == 0,
                "@last": i == len(items) - 1,
            }
            # Process the content for this item
            item_content = _process_variables(content, item_vars, strict=False)
            result.append(item_content)

        return "".join(result)

    return each_pattern.sub(replace_each, template)
