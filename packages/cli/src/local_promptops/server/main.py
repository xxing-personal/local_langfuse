"""FastAPI server for extension interaction."""

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional, Dict, Any
import os
from ..db.connection import get_db_connection
from ..db.prompts import list_prompts, create_prompt_version, get_latest_version, get_prompt_by_name, get_version
from ..core.parser import parse_prompt_file, parse_prompt_from_file, list_prompts_in_file, parse_yaml_prompts_file
from ..core.compiler import compile_template, compile_chat
import difflib
import re
from ..llm import create_provider
from ..llm.provider import Message

app = FastAPI(
    title="PromptOps API",
    description="Local-first prompt management and LLM API",
    version="0.1.0",
)

# Allow CORS for VS Code extension
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DB_PATH = os.environ.get("PROMPTOPS_DB_PATH", ".promptops/prompts.db")

# Global LLM provider (lazy initialized)
_llm_provider = None


def get_llm_provider():
    """Get or create the LLM provider."""
    global _llm_provider
    if _llm_provider is None:
        _llm_provider = create_provider()
    return _llm_provider


# ============== Request/Response Models ==============

class PromptSummary(BaseModel):
    name: str
    type: str
    description: Optional[str]
    created_at: str
    updated_at: str


class ChatRequest(BaseModel):
    """Request for chat completion."""
    messages: List[Dict[str, str]]  # [{"role": "user", "content": "..."}]
    model: str = "gemini-2.5-flash"
    temperature: float = 0.7
    max_tokens: Optional[int] = None
    system_instruction: Optional[str] = None


class ChatResponse(BaseModel):
    """Response from chat completion."""
    content: str
    model: str
    usage: Optional[Dict[str, Any]] = None


class GenerateRequest(BaseModel):
    """Request for text generation."""
    prompt: str
    model: str = "gemini-2.5-flash"
    temperature: float = 0.7
    max_tokens: Optional[int] = None
    system_instruction: Optional[str] = None


class GenerateResponse(BaseModel):
    """Response from text generation."""
    content: str
    model: str
    usage: Optional[Dict[str, Any]] = None


class CompileAndChatRequest(BaseModel):
    """Request to compile a prompt template and send to LLM."""
    prompt_content: str
    prompt_type: str = "text"  # "text" or "chat"
    variables: Dict[str, Any] = {}
    model: str = "gemini-2.5-flash"
    temperature: float = 0.7
    max_tokens: Optional[int] = None


class CompileRequest(BaseModel):
    """Request to compile a prompt template without LLM call."""
    prompt_content: str
    prompt_type: str = "text"
    variables: Dict[str, Any] = {}


class CompileResponse(BaseModel):
    """Response from prompt compilation."""
    compiled: Any  # str for text, List[Dict] for chat
    prompt_type: str


# ============== Health & Info ==============

@app.get("/health")
def health():
    """Health check endpoint."""
    return {"status": "ok", "version": "0.1.0"}


@app.get("/info")
def info():
    """Get server info and available models."""
    return {
        "version": "0.1.0",
        "db_path": DB_PATH,
        "models": [
            {"id": "gemini-2.5-flash", "name": "Gemini 2.5 Flash", "provider": "google"},
            {"id": "gemini-2.5-pro", "name": "Gemini 2.5 Pro", "provider": "google"},
            {"id": "gemini-2.0-flash", "name": "Gemini 2.0 Flash", "provider": "google"},
        ],
    }


# ============== Prompt Operations ==============

@app.get("/prompts", response_model=List[PromptSummary])
def get_prompts():
    """List all prompts."""
    try:
        with get_db_connection(DB_PATH) as conn:
            return list_prompts(conn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class PromptImportRequest(BaseModel):
    """Request to import a prompt from a file."""
    file_path: str
    prompt_name: Optional[str] = None  # For YAML files with multiple prompts
    label: Optional[str] = None


class PromptAddRequest(BaseModel):
    """Request to add a prompt from a file with message."""
    file_path: str
    prompt_to_import: Optional[str] = None  # For YAML files
    message: Optional[str] = None
    label: Optional[str] = None


class PromptDiffRequest(BaseModel):
    """Request to diff a file against database."""
    file_path: str
    prompt_name: Optional[str] = None  # For YAML files or override
    version: Optional[int] = None  # Compare against specific version


class PromptDiffResponse(BaseModel):
    """Response from prompt diff."""
    has_changes: bool
    prompt_name: str
    file_content: str
    db_content: Optional[str] = None
    db_version: Optional[int] = None
    diff_lines: List[str]
    additions: int
    deletions: int


class FilePromptsResponse(BaseModel):
    """Response listing prompts in a file."""
    file_path: str
    prompts: List[str]


@app.post("/prompts/import")
def import_prompt_file(path: str = None, request: PromptImportRequest = None):
    """Import a prompt from a file (supports both .prompt.md and .yaml)."""
    # Support both query param and request body
    file_path = path or (request.file_path if request else None)
    prompt_name = request.prompt_name if request else None
    label = request.label if request else None
    
    if not file_path:
        raise HTTPException(status_code=400, detail="File path required")
    
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="File not found")
    
    try:
        meta, template = parse_prompt_from_file(file_path, prompt_name)
        name = meta.get("name")
        if not name:
            raise ValueError("Name missing")
        
        with get_db_connection(DB_PATH) as conn:
            result = create_prompt_version(
                conn, name, template, 
                meta.get("type", "text"), 
                meta.get("description"), 
                meta.get("config")
            )
            
            if label:
                from ..db.prompts import set_label
                set_label(conn, name, label, result["version_int"])
            
            return result
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/prompts/add")
def add_prompt(request: PromptAddRequest):
    """
    Add a new version of a prompt from a file.
    
    Similar to import but with explicit message support.
    """
    if not os.path.exists(request.file_path):
        raise HTTPException(status_code=404, detail="File not found")
    
    try:
        meta, template = parse_prompt_from_file(request.file_path, request.prompt_to_import)
        name = meta.get("name")
        if not name:
            raise ValueError("Name missing")
        
        # Use message as description if provided
        description = request.message or meta.get("description")
        
        with get_db_connection(DB_PATH) as conn:
            # Check if exists
            existing = get_prompt_by_name(conn, name)
            action = "updated" if existing else "created"
            
            result = create_prompt_version(
                conn, name, template, 
                meta.get("type", "text"), 
                description,
                meta.get("config")
            )
            
            if request.label:
                from ..db.prompts import set_label
                set_label(conn, name, request.label, result["version_int"])
            
            return {
                **result,
                "action": action,
                "message": request.message,
            }
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/prompts/diff", response_model=PromptDiffResponse)
def diff_prompt(request: PromptDiffRequest):
    """
    Compare a prompt file against the database version.
    
    Returns unified diff and statistics.
    """
    if not os.path.exists(request.file_path):
        raise HTTPException(status_code=404, detail="File not found")
    
    try:
        meta, file_content = parse_prompt_from_file(request.file_path, request.prompt_name)
        name = request.prompt_name or meta.get("name")
        
        if not name:
            raise ValueError("Could not determine prompt name")
        
        with get_db_connection(DB_PATH) as conn:
            if request.version:
                db_version = get_version(conn, name, request.version)
            else:
                db_version = get_latest_version(conn, name)
            
            if not db_version:
                # Prompt not in database - show as all additions
                file_lines = file_content.strip().splitlines(keepends=True)
                diff_lines = [f"+{line.rstrip()}" for line in file_lines]
                return PromptDiffResponse(
                    has_changes=True,
                    prompt_name=name,
                    file_content=file_content.strip(),
                    db_content=None,
                    db_version=None,
                    diff_lines=diff_lines,
                    additions=len(file_lines),
                    deletions=0,
                )
            
            db_content = db_version["content"]
            db_ver_int = db_version["version_int"]
            
            # Generate diff
            file_lines = file_content.strip().splitlines(keepends=True)
            db_lines = db_content.strip().splitlines(keepends=True)
            
            diff = list(difflib.unified_diff(
                db_lines,
                file_lines,
                fromfile=f"database (v{db_ver_int})",
                tofile=f"file ({request.file_path})",
                n=3,
            ))
            
            diff_lines = [line.rstrip() for line in diff]
            
            additions = sum(1 for line in diff if line.startswith("+") and not line.startswith("+++"))
            deletions = sum(1 for line in diff if line.startswith("-") and not line.startswith("---"))
            
            return PromptDiffResponse(
                has_changes=len(diff) > 0,
                prompt_name=name,
                file_content=file_content.strip(),
                db_content=db_content.strip(),
                db_version=db_ver_int,
                diff_lines=diff_lines,
                additions=additions,
                deletions=deletions,
            )
            
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.get("/prompts/list-file", response_model=FilePromptsResponse)
def list_file_prompts(file_path: str):
    """List all prompts defined in a file (YAML or MD)."""
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="File not found")
    
    try:
        names = list_prompts_in_file(file_path)
        return FilePromptsResponse(file_path=file_path, prompts=names)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


# ============== Helper Functions ==============

def parse_chat_content(content: str) -> list[dict[str, str]]:
    """
    Parse chat prompt content into a list of messages.
    
    Supports markdown format:
    ## system
    You are a helpful assistant.
    
    ## user
    Hello!
    
    ## assistant
    Hi there!
    """
    messages = []
    
    # Split by role headers (## role or # role)
    role_pattern = re.compile(r'^#{1,2}\s*(system|user|assistant|human)\s*$', re.MULTILINE | re.IGNORECASE)
    
    parts = role_pattern.split(content)
    
    # First part before any role header is ignored or treated as system
    if len(parts) <= 1:
        # No role headers found, treat entire content as user message
        return [{"role": "user", "content": content.strip()}]
    
    # parts[0] is content before first role, parts[1] is first role, parts[2] is content, etc.
    for i in range(1, len(parts), 2):
        role = parts[i].lower()
        if role == "human":
            role = "user"
        content_part = parts[i + 1].strip() if i + 1 < len(parts) else ""
        if content_part:
            messages.append({"role": role, "content": content_part})
    
    return messages if messages else [{"role": "user", "content": content.strip()}]


# ============== Compilation ==============

@app.post("/compile", response_model=CompileResponse)
def compile_prompt(request: CompileRequest):
    """Compile a prompt template with variables."""
    try:
        if request.prompt_type == "chat":
            # Parse chat content into messages, then compile each
            messages = parse_chat_content(request.prompt_content)
            compiled = compile_chat(messages, request.variables)
            return CompileResponse(compiled=compiled, prompt_type="chat")
        else:
            compiled = compile_template(request.prompt_content, request.variables)
            return CompileResponse(compiled=compiled, prompt_type="text")
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


# ============== LLM Operations ==============

@app.post("/llm/generate", response_model=GenerateResponse)
def llm_generate(request: GenerateRequest):
    """Generate text from a prompt."""
    try:
        provider = get_llm_provider()
        response = provider.generate(
            request.prompt,
            model=request.model,
            temperature=request.temperature,
            max_tokens=request.max_tokens,
            system_instruction=request.system_instruction,
        )
        return GenerateResponse(
            content=response.text,
            model=request.model,
            usage=response.usage,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/llm/chat", response_model=ChatResponse)
def llm_chat(request: ChatRequest):
    """Chat completion with messages."""
    try:
        provider = get_llm_provider()
        
        # Convert dict messages to Message objects
        messages = []
        for msg in request.messages:
            messages.append(Message(
                role=msg.get("role", "user"),
                content=msg.get("content", ""),
            ))
        
        # Add system instruction as first message if provided
        if request.system_instruction:
            messages.insert(0, Message(role="system", content=request.system_instruction))
        
        response = provider.chat(
            messages,
            model=request.model,
            temperature=request.temperature,
            max_tokens=request.max_tokens,
        )
        
        return ChatResponse(
            content=response.text,
            model=request.model,
            usage=response.usage,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/llm/compile-and-chat", response_model=ChatResponse)
def llm_compile_and_chat(request: CompileAndChatRequest):
    """Compile a prompt template and send to LLM in one call."""
    try:
        provider = get_llm_provider()
        
        if request.prompt_type == "chat":
            # Parse chat content into messages, then compile each
            parsed_messages = parse_chat_content(request.prompt_content)
            compiled_messages = compile_chat(parsed_messages, request.variables)
            messages = [
                Message(role=msg["role"], content=msg["content"])
                for msg in compiled_messages
            ]
            response = provider.chat(
                messages,
                model=request.model,
                temperature=request.temperature,
                max_tokens=request.max_tokens,
            )
        else:
            # Compile text template
            compiled_text = compile_template(request.prompt_content, request.variables)
            response = provider.generate(
                compiled_text,
                model=request.model,
                temperature=request.temperature,
                max_tokens=request.max_tokens,
            )
        
        return ChatResponse(
            content=response.text,
            model=request.model,
            usage=response.usage,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8000)

