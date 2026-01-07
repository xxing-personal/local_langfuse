"""Type definitions for local_promptops."""

from dataclasses import dataclass
from typing import Any, TypedDict


class Message(TypedDict):
    role: str
    content: str


@dataclass
class PromptRef:
    name: str
    version_id: str
    version_int: int
    type: str
    content: str
    config: dict


@dataclass
class PromptSummary:
    name: str
    type: str
    description: str | None
    created_at: str
    updated_at: str


@dataclass
class Run:
    id: str
    kind: str
    prompt_version_id: str
    label_used: str | None
    input: dict
    output: Any
    started_at: str
    finished_at: str | None
    latency_ms: int | None
    tokens_in: int | None
    tokens_out: int | None
    cost_usd: float | None
    status: str
    error_text: str | None
    metadata: dict | None


@dataclass
class RunParams:
    prompt_version_id: str
    input: dict
    output: Any = None
    label_used: str | None = None
    latency_ms: int | None = None
    tokens_in: int | None = None
    tokens_out: int | None = None
    cost_usd: float | None = None
    status: str = "ok"
    error_text: str | None = None
    metadata: dict | None = None


@dataclass
class GetPromptOptions:
    label: str | None = None
    version: int | None = None

