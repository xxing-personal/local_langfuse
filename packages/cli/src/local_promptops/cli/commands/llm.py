"""LLM CLI commands."""

import os
import typer
from rich.console import Console
from rich.panel import Panel
from rich.markdown import Markdown

from ...llm import create_provider

app = typer.Typer(help="LLM commands for testing and interacting with Vertex AI / Gemini.")
console = Console()


def _show_auth_help():
    """Show authentication help."""
    console.print("\n[yellow]Authentication required![/yellow]\n")
    console.print("Choose one of these options:\n")
    console.print("[bold]Option 1: Vertex AI (GCP)[/bold]")
    console.print("  Run: [cyan]gcloud auth application-default login[/cyan]")
    console.print("  This uses your Google Cloud project (prompt-483522)\n")
    console.print("[bold]Option 2: Gemini API Key[/bold]")
    console.print("  1. Get a key from: [cyan]https://aistudio.google.com/app/apikey[/cyan]")
    console.print("  2. Set env var: [cyan]export GEMINI_API_KEY=your-key[/cyan]\n")


@app.command("test")
def test_llm(
    prompt: str = typer.Argument(..., help="Prompt to send to the LLM"),
    model: str = typer.Option("gemini-2.5-flash", "--model", "-m", help="Model to use"),
    temperature: float = typer.Option(0.7, "--temperature", "-t", help="Sampling temperature"),
    stream: bool = typer.Option(False, "--stream", "-s", help="Stream the response"),
):
    """
    Test the LLM connection by sending a prompt.
    
    Example:
        promptops llm test "What is Python?"
        promptops llm test "Explain async/await" --stream
    """
    # Check for API key
    api_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    use_vertexai = api_key is None
    
    provider = create_provider()
    
    backend = "Vertex AI (GCP)" if use_vertexai else "Gemini API"
    console.print(f"[dim]Backend: {backend}[/dim]")
    console.print(f"[dim]Model: {model}[/dim]")
    console.print(f"[dim]Temperature: {temperature}[/dim]")
    console.print()
    
    try:
        if stream:
            console.print("[bold]Response:[/bold]")
            for chunk in provider.generate_stream(
                prompt,
                model=model,
                temperature=temperature,
            ):
                console.print(chunk, end="")
            console.print()
        else:
            with console.status("[bold green]Generating response..."):
                response = provider.generate(
                    prompt,
                    model=model,
                    temperature=temperature,
                )
            
            console.print(Panel(
                Markdown(response.text),
                title="Response",
                border_style="green",
            ))
            
            if response.usage:
                console.print(f"\n[dim]Tokens: {response.usage}[/dim]")
    
    except Exception as e:
        error_msg = str(e)
        if "credentials were not found" in error_msg or "Could not automatically determine credentials" in error_msg:
            _show_auth_help()
        else:
            console.print(f"[red]Error: {e}[/red]")
        raise typer.Exit(1)


@app.command("chat")
def chat_mode(
    model: str = typer.Option("gemini-2.5-flash", "--model", "-m", help="Model to use"),
    temperature: float = typer.Option(0.7, "--temperature", "-t", help="Sampling temperature"),
    system: str = typer.Option(None, "--system", "-s", help="System instruction"),
):
    """
    Start an interactive chat session.
    
    Example:
        promptops llm chat
        promptops llm chat --system "You are a Python expert"
    """
    from ...llm.provider import Message
    
    provider = create_provider()
    messages = []
    
    if system:
        messages.append(Message(role="system", content=system))
        console.print(f"[dim]System: {system}[/dim]")
    
    console.print(f"[dim]Model: {model} | Temperature: {temperature}[/dim]")
    console.print("[dim]Type 'exit' or 'quit' to end the chat.[/dim]")
    console.print()
    
    try:
        while True:
            user_input = console.input("[bold blue]You:[/bold blue] ")
            
            if user_input.lower() in ("exit", "quit", "q"):
                console.print("[dim]Goodbye![/dim]")
                break
            
            if not user_input.strip():
                continue
            
            messages.append(Message(role="user", content=user_input))
            
            with console.status("[bold green]Thinking..."):
                response = provider.chat(
                    messages,
                    model=model,
                    temperature=temperature,
                )
            
            messages.append(Message(role="assistant", content=response.text))
            
            console.print(f"[bold green]Assistant:[/bold green] {response.text}")
            console.print()
    
    except KeyboardInterrupt:
        console.print("\n[dim]Chat ended.[/dim]")


@app.command("models")
def list_models():
    """
    List available models.
    
    Note: This shows commonly used Gemini models.
    """
    models = [
        ("gemini-2.5-flash", "Fast and efficient, good for most tasks"),
        ("gemini-2.5-pro", "Most capable, best for complex reasoning"),
        ("gemini-2.0-flash", "Previous generation flash model"),
        ("gemini-1.5-flash", "Older flash model with 1M context"),
        ("gemini-1.5-pro", "Older pro model with 2M context"),
    ]
    
    console.print("[bold]Available Gemini Models:[/bold]\n")
    for name, desc in models:
        console.print(f"  [cyan]{name}[/cyan]")
        console.print(f"    {desc}\n")


@app.command("auth")
def auth_status():
    """
    Check authentication status and show setup instructions.
    """
    api_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    
    console.print("[bold]LLM Authentication Status[/bold]\n")
    
    if api_key:
        masked_key = api_key[:8] + "..." + api_key[-4:] if len(api_key) > 12 else "***"
        console.print(f"[green]✓[/green] Gemini API Key found: {masked_key}")
        console.print("  Using Gemini API (not Vertex AI)")
    else:
        console.print("[yellow]○[/yellow] No Gemini API key found")
        console.print("  Will use Vertex AI with Application Default Credentials")
        
        # Check for ADC
        try:
            import google.auth
            credentials, project = google.auth.default()
            console.print(f"[green]✓[/green] GCP credentials found for project: {project}")
        except Exception:
            console.print("[red]✗[/red] No GCP credentials found")
    
    console.print("\n[bold]Setup Instructions:[/bold]")
    _show_auth_help()

