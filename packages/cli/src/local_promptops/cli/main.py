"""CLI entry point."""

import typer
from .commands import init, prompt, eval, serve, llm

app = typer.Typer(name="promptops", help="Local PromptOps CLI")

app.add_typer(init.app, name="init")
app.add_typer(prompt.app, name="prompt")
app.add_typer(eval.app, name="eval")
app.add_typer(serve.app, name="serve")
app.add_typer(llm.app, name="llm")

if __name__ == "__main__":
    app()

