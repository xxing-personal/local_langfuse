"""Serve command."""

import typer
import uvicorn
import os

app = typer.Typer()


@app.callback(invoke_without_command=True)
def main(
    ctx: typer.Context,
    host: str = typer.Option("127.0.0.1", help="Host to bind"),
    port: int = typer.Option(8000, help="Port to bind"),
    db_path: str = typer.Option(".promptops/prompts.db", help="Path to database"),
):
    """Start the API server."""
    if ctx.invoked_subcommand is None:
        os.environ["PROMPTOPS_DB_PATH"] = db_path
        typer.echo(f"Starting server at http://{host}:{port} with db {db_path}")
        from ...server.main import app as fastapi_app
        uvicorn.run(fastapi_app, host=host, port=port)

