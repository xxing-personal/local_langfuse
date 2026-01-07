"""Tests for the template compiler."""

import pytest

from local_promptops import compile_template, compile_chat


class TestVariableSubstitution:
    def test_simple_variable(self):
        result = compile_template("Hello {{name}}!", {"name": "Alice"})
        assert result == "Hello Alice!"

    def test_multiple_variables(self):
        result = compile_template(
            "Hello {{name}}, welcome to {{city}}!",
            {"name": "Bob", "city": "Paris"},
        )
        assert result == "Hello Bob, welcome to Paris!"

    def test_nested_variable(self):
        result = compile_template(
            "Hello {{user.name}}!",
            {"user": {"name": "Charlie"}},
        )
        assert result == "Hello Charlie!"

    def test_missing_variable_strict(self):
        with pytest.raises(ValueError, match="Variable 'name' not found"):
            compile_template("Hello {{name}}!", {}, strict=True)

    def test_missing_variable_non_strict(self):
        result = compile_template("Hello {{name}}!", {}, strict=False)
        assert result == "Hello {{name}}!"


class TestConditionals:
    def test_if_true(self):
        result = compile_template(
            "{{#if premium}}VIP{{/if}}",
            {"premium": True},
        )
        assert result == "VIP"

    def test_if_false(self):
        result = compile_template(
            "{{#if premium}}VIP{{/if}}",
            {"premium": False},
        )
        assert result == ""

    def test_if_else_true(self):
        result = compile_template(
            "{{#if logged_in}}Welcome{{else}}Please login{{/if}}",
            {"logged_in": True},
        )
        assert result == "Welcome"

    def test_if_else_false(self):
        result = compile_template(
            "{{#if logged_in}}Welcome{{else}}Please login{{/if}}",
            {"logged_in": False},
        )
        assert result == "Please login"

    def test_unless_true(self):
        result = compile_template(
            "{{#unless muted}}🔔{{/unless}}",
            {"muted": True},
        )
        assert result == ""

    def test_unless_false(self):
        result = compile_template(
            "{{#unless muted}}🔔{{/unless}}",
            {"muted": False},
        )
        assert result == "🔔"


class TestLoops:
    def test_each_with_this(self):
        result = compile_template(
            "Tags: {{#each tags}}#{{this}} {{/each}}",
            {"tags": ["python", "ai", "llm"]},
        )
        assert result == "Tags: #python #ai #llm "

    def test_each_with_alias(self):
        result = compile_template(
            "{{#each users as |u|}}{{u.name}}, {{/each}}",
            {"users": [{"name": "Alice"}, {"name": "Bob"}]},
        )
        assert result == "Alice, Bob, "

    def test_each_empty_array(self):
        result = compile_template(
            "Items: {{#each items}}{{this}}{{/each}}",
            {"items": []},
        )
        assert result == "Items: "


class TestChatCompilation:
    def test_compile_chat_messages(self):
        messages = [
            {"role": "system", "content": "You are a helpful assistant."},
            {"role": "user", "content": "Hello {{name}}!"},
        ]
        result = compile_chat(messages, {"name": "Alice"})
        assert len(result) == 2
        assert result[0]["role"] == "system"
        assert result[0]["content"] == "You are a helpful assistant."
        assert result[1]["role"] == "user"
        assert result[1]["content"] == "Hello Alice!"

