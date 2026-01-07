"""Eval commands."""

import typer
from ...eval.runner import EvalRunner

app = typer.Typer()


@app.command("run")
def run_eval(
    spec_path: str = typer.Argument(..., help="Path to eval spec yaml"),
    db_path: str = typer.Option(".promptops/prompts.db", help="Path to database"),
):
    """Run an evaluation."""
    runner = EvalRunner(db_path)
    try:
        typer.echo(f"Running eval from {spec_path}...")
        runner.run(spec_path)
        typer.echo("Evaluation completed.")
    except Exception as e:
        typer.echo(f"Evaluation failed: {e}")
        raise typer.Exit(code=1)

