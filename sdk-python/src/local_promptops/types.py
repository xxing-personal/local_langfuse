"""Type definitions for local_promptops SDK."""

from dataclasses import dataclass, field
from typing import Any, TypedDict, Optional


class Message(TypedDict):
    """Chat message with role and content."""
    role: str
    content: str


@dataclass
class PromptRef:
    """Reference to a prompt version with content."""
    name: str
    version_id: str
    version_int: int
    type: str
    content: str
    config: dict = field(default_factory=dict)


@dataclass
class PromptSummary:
    """Summary of a prompt (without content)."""
    name: str
    type: str
    description: Optional[str]
    created_at: str
    updated_at: str


@dataclass
class Run:
    """A logged run record."""
    id: str
    kind: str
    prompt_version_id: str
    label_used: Optional[str]
    input: dict
    output: Any
    started_at: str
    finished_at: Optional[str]
    latency_ms: Optional[int]
    tokens_in: Optional[int]
    tokens_out: Optional[int]
    cost_usd: Optional[float]
    status: str
    error_text: Optional[str]
    metadata: Optional[dict]


@dataclass
class RunParams:
    """Parameters for logging a run."""
    prompt_version_id: str
    input: dict
    output: Any = None
    label_used: Optional[str] = None
    latency_ms: Optional[int] = None
    tokens_in: Optional[int] = None
    tokens_out: Optional[int] = None
    cost_usd: Optional[float] = None
    status: str = "ok"
    error_text: Optional[str] = None
    metadata: Optional[dict] = None


@dataclass
class GetPromptOptions:
    """Options for getting a prompt."""
    label: Optional[str] = None
    version: Optional[int] = None

