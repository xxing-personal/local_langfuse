"""Tests for the template compiler."""

import pytest

from local_promptops.compiler import compile_chat, compile_template, extract_variables


class TestCompileTemplate:
    """Tests for compile_template function."""

    def test_simple_variable(self) -> None:
        result = compile_template("Hello {{name}}!", {"name": "Alice"})
        assert result == "Hello Alice!"

    def test_multiple_variables(self) -> None:
        result = compile_template(
            "{{greeting}} {{name}}!", {"greeting": "Hello", "name": "Bob"}
        )
        assert result == "Hello Bob!"

    def test_nested_variable(self) -> None:
        result = compile_template(
            "Hello {{user.name}}!", {"user": {"name": "Charlie"}}
        )
        assert result == "Hello Charlie!"

    def test_deeply_nested_variable(self) -> None:
        result = compile_template(
            "Value: {{a.b.c}}", {"a": {"b": {"c": "deep"}}}
        )
        assert result == "Value: deep"

    def test_variable_with_spaces(self) -> None:
        result = compile_template("Hello {{ name }}!", {"name": "David"})
        assert result == "Hello David!"

    def test_missing_variable_strict(self) -> None:
        with pytest.raises(ValueError, match="Variable 'name' not found"):
            compile_template("Hello {{name}}!", {}, strict=True)

    def test_missing_variable_non_strict(self) -> None:
        result = compile_template("Hello {{name}}!", {}, strict=False)
        assert result == "Hello {{name}}!"

    def test_dict_value(self) -> None:
        result = compile_template("Data: {{data}}", {"data": {"key": "value"}})
        assert result == 'Data: {"key": "value"}'

    def test_list_value(self) -> None:
        result = compile_template("Items: {{items}}", {"items": [1, 2, 3]})
        assert result == "Items: [1, 2, 3]"

    def test_number_value(self) -> None:
        result = compile_template("Count: {{count}}", {"count": 42})
        assert result == "Count: 42"


class TestConditionals:
    """Tests for conditional blocks."""

    def test_if_true(self) -> None:
        result = compile_template(
            "{{#if show}}visible{{/if}}", {"show": True}
        )
        assert result == "visible"

    def test_if_false(self) -> None:
        result = compile_template(
            "{{#if show}}visible{{/if}}", {"show": False}
        )
        assert result == ""

    def test_if_else_true(self) -> None:
        result = compile_template(
            "{{#if show}}yes{{else}}no{{/if}}", {"show": True}
        )
        assert result == "yes"

    def test_if_else_false(self) -> None:
        result = compile_template(
            "{{#if show}}yes{{else}}no{{/if}}", {"show": False}
        )
        assert result == "no"

    def test_unless_true(self) -> None:
        result = compile_template(
            "{{#unless hide}}visible{{/unless}}", {"hide": True}
        )
        assert result == ""

    def test_unless_false(self) -> None:
        result = compile_template(
            "{{#unless hide}}visible{{/unless}}", {"hide": False}
        )
        assert result == "visible"

    def test_if_with_truthy_value(self) -> None:
        result = compile_template(
            "{{#if value}}has value{{/if}}", {"value": "something"}
        )
        assert result == "has value"

    def test_if_with_falsy_value(self) -> None:
        result = compile_template(
            "{{#if value}}has value{{/if}}", {"value": ""}
        )
        assert result == ""


class TestLoops:
    """Tests for loop blocks."""

    def test_each_simple(self) -> None:
        result = compile_template(
            "{{#each items}}{{this}} {{/each}}",
            {"items": ["a", "b", "c"]},
        )
        assert result == "a b c "

    def test_each_with_alias(self) -> None:
        result = compile_template(
            "{{#each items as |item|}}{{item}} {{/each}}",
            {"items": ["x", "y", "z"]},
        )
        assert result == "x y z "

    def test_each_with_objects(self) -> None:
        result = compile_template(
            "{{#each users as |user|}}{{user.name}} {{/each}}",
            {"users": [{"name": "Alice"}, {"name": "Bob"}]},
        )
        assert result == "Alice Bob "

    def test_each_empty_array(self) -> None:
        result = compile_template(
            "{{#each items}}{{this}}{{/each}}", {"items": []}
        )
        assert result == ""

    def test_each_non_array(self) -> None:
        result = compile_template(
            "{{#each items}}{{this}}{{/each}}", {"items": "not an array"}
        )
        assert result == ""


class TestExtractVariables:
    """Tests for extract_variables function."""

    def test_simple_variables(self) -> None:
        result = extract_variables("Hello {{name}} and {{greeting}}!")
        assert result == ["greeting", "name"]

    def test_nested_variables(self) -> None:
        result = extract_variables("{{user.name}} - {{user.email}}")
        assert result == ["user"]

    def test_conditional_variables(self) -> None:
        result = extract_variables("{{#if show}}{{value}}{{/if}}")
        assert result == ["show", "value"]

    def test_loop_variables(self) -> None:
        result = extract_variables("{{#each items}}{{name}}{{/each}}")
        assert result == ["items", "name"]

    def test_no_duplicates(self) -> None:
        result = extract_variables("{{name}} {{name}} {{name}}")
        assert result == ["name"]


class TestCompileChat:
    """Tests for compile_chat function."""

    def test_compile_messages(self) -> None:
        messages = [
            {"role": "system", "content": "You are {{persona}}."},
            {"role": "user", "content": "Hello {{name}}!"},
        ]
        result = compile_chat(messages, {"persona": "helpful", "name": "Alice"})
        assert len(result) == 2
        assert result[0]["role"] == "system"
        assert result[0]["content"] == "You are helpful."
        assert result[1]["role"] == "user"
        assert result[1]["content"] == "Hello Alice!"

    def test_compile_preserves_roles(self) -> None:
        messages = [
            {"role": "system", "content": "System"},
            {"role": "user", "content": "User"},
            {"role": "assistant", "content": "Assistant"},
        ]
        result = compile_chat(messages, {})
        assert [m["role"] for m in result] == ["system", "user", "assistant"]
