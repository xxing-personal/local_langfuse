"""Init command."""

import typer
from ...db.schema import init_db

app = typer.Typer()


@app.callback(invoke_without_command=True)
def main(
    db_path: str = typer.Option(".promptops/prompts.db", help="Path to database"),
    force: bool = typer.Option(False, help="Force initialization")
):
    """Initialize the prompt database."""
    typer.echo(f"Initializing database at {db_path}...")
    try:
        init_db(db_path)
        typer.echo("Database initialized successfully.")
    except Exception as e:
        typer.echo(f"Error initializing database: {e}")
        raise typer.Exit(code=1)

