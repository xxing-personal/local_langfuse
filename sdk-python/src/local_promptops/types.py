"""Type definitions for the PromptOps SDK."""

from dataclasses import dataclass
from typing import Any, Literal, TypedDict


class Message(TypedDict, total=False):
    """A chat message."""

    role: Literal["system", "user", "assistant"]
    content: str


@dataclass
class PromptRef:
    """Reference to a prompt version."""

    name: str
    version_id: str
    version_int: int
    type: Literal["text", "chat"]
    content: str
    config: dict[str, Any]


@dataclass
class GetPromptOptions:
    """Options for getting a prompt."""

    label: str | None = None
    version: int | None = None


@dataclass
class RunParams:
    """Parameters for logging a run."""

    prompt_version_id: str
    input: dict[str, Any]
    output: Any | None = None
    label_used: str | None = None
    latency_ms: int | None = None
    tokens_in: int | None = None
    tokens_out: int | None = None
    cost_usd: float | None = None
    status: Literal["ok", "error"] = "ok"
    error_text: str | None = None
    metadata: dict[str, Any] | None = None


@dataclass
class Run:
    """A logged run record."""

    id: str
    kind: str
    prompt_version_id: str
    label_used: str | None
    input: Any
    output: Any
    started_at: str
    finished_at: str | None
    latency_ms: int | None
    tokens_in: int | None
    tokens_out: int | None
    cost_usd: float | None
    status: Literal["ok", "error"]
    error_text: str | None
    metadata: dict[str, Any] | None


@dataclass
class PromptSummary:
    """Summary of a prompt."""

    name: str
    type: Literal["text", "chat"]
    description: str | None
    created_at: str
    updated_at: str
