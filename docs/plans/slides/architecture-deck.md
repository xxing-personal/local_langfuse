---
marp: true
theme: default
paginate: true
header: "Local PromptOps Architecture"
footer: "Confidential - For Architects"
---

# Local PromptOps Architecture
## Enterprise-Grade Local-First Prompt Management

---

# Architecture Vision

Local PromptOps is designed to solve the "Prompt Chaos" in AI development by providing:
- **Local-First Consistency**: All data stays on the developer machine.
- **Atomic Reproducibility**: Content-hash based versioning.
- **High-Performance Observability**: Low-latency run logging with SQLite.
- **Cross-Language SDKs**: Unified management for Node.js and Python.

---

# High-Level System Architecture

/diagram "Create a professional system architecture diagram showing Applications (Node.js, Python), SDK Layer, SQLite Database (.promptops/prompts.db), and Management Layer (CLI, VS Code Extension). Use clean boxes and arrows, professional colors, and clear labels."

---

# Core Philosophy: The Single Source of Truth

- **SQLite Database**: Centralized storage for prompts, versions, labels, datasets, and runs.
- **WAL Mode**: Enables high concurrency for local development.
- **Zero Config**: No infrastructure overhead for teams.

---

# Package Structure

/diagram "A technical diagram of the package structure. Root: local_langfuse/. Packages: core (db, prompt, eval, llm), cli (commands), extension (views, editor, services). SDKs: sdk-ts, sdk-python. Show dependencies from SDK/CLI/Extension to Core."

---

# Prompt Management: Immutable Versions

/story --count=3 --variations="step-by-step process"
"Frame 1: A developer edits a .prompt.md file. The system calculates a content hash."
"Frame 2: The CLI imports the prompt. It checks if the hash already exists. If not, it creates a new immutable version in SQLite."
"Frame 3: A label (e.g., 'production') is moved to point to the new version. The old version remains intact for rollback."

---

# The LLM Abstraction Layer

- **Native Fetch**: Zero dependencies on vendor SDKs.
- **Provider Registry**: Unified interface for OpenAI, Anthropic, Google, and Mocking.
- **Automatic Inference**: Resolves provider from model strings (e.g., `gpt-4` -> OpenAI).

/diagram "A flowchart showing how the LLM Registry resolves a model name to a specific Provider Implementation and executes a Chat call."

---

# Runtime Data Flow: Compilation & Execution

/story --count=2
"Frame 1: App requests a prompt by label. SDK retrieves the immutable content from SQLite."
"Frame 2: Compiler processes Handlebars-like syntax (if/each) and returns the final string to the application."

---

# Evaluation Framework

Support for:
- **Sync**: Template validation.
- **Async**: LLM-based scoring.
- **Realtime**: Audio/Voice evaluations.
- **Image**: Visual generation testing.

/diagram "A professional diagram showing the Evaluation Flow: Eval Spec -> CLI Runner -> Dataset -> Runner Selection (Sync/Async/Realtime/Image) -> Results + Artifacts."

---

# Design Decisions & Trade-offs

| Decision | Rationale | Trade-off |
|----------|-----------|-----------|
| **SQLite** | Portability & Zero-Config | No multi-machine sync |
| **Immutable Versions** | Reproducibility & Safety | More storage (minimal) |
| **Read-Only SDKs** | Prevents runtime accidents | Requires CLI/Extension for updates |
| **Labels** | Decoupled deployment | Metadata management |

---

# Performance Characteristics

/diagram "A dashboard-style diagram showing typical latencies: Get Prompt (1ms), Log Run (2ms), Template Compilation (<1ms). Show scaling limits for 10k prompts and 100k runs/day."

---

# Security & Compliance

- **Protected Labels**: `production` requires `--force` to update.
- **SQL Injection Protection**: All queries are parameterized.
- **Data Privacy**: No cloud exposure; data never leaves the developer's machine.

---

# Future Extensibility

- **Storage Backends**: Pluggable interface for Remote (Postgres/Cloud) storage.
- **Custom Scorers**: Extension points for proprietary evaluation logic.
- **Telemetry**: Exporting runs to enterprise observability stacks.

---

# Q&A
## Local PromptOps: The Foundation for Reliable AI Workflows
