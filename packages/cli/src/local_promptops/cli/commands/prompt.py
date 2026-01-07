"""Prompt commands."""

import typer
import os
import difflib
from rich.console import Console
from rich.syntax import Syntax
from rich.panel import Panel
from rich.table import Table
from ...db.connection import get_db_connection
from ...db.prompts import create_prompt_version, set_label, list_prompts, get_prompt_by_name, get_latest_version
from ...core.parser import parse_prompt_file, parse_prompt_from_file, list_prompts_in_file, parse_yaml_prompts_file

app = typer.Typer(help="Prompt management commands.")
console = Console()


@app.command("import")
def import_prompt(
    file_path: str = typer.Argument(..., help="Path to .prompt.md or .yaml file"),
    db_path: str = typer.Option(".promptops/prompts.db", "--db", help="Path to database"),
    label: str = typer.Option(None, "--label", "-l", help="Label to set (e.g. production)"),
    prompt_name: str = typer.Option(None, "--prompt", "-p", help="For YAML files: which prompt to import"),
):
    """
    Import a prompt from a file.
    
    Supports both .prompt.md and .yaml formats.
    
    Examples:
        promptops prompt import greeting.prompt.md
        promptops prompt import prompts.yaml --prompt stock_market_summary
        promptops prompt import prompts.yaml --prompt macro_summary --label production
    """
    if not os.path.exists(file_path):
        console.print(f"[red]File not found: {file_path}[/red]")
        raise typer.Exit(code=1)

    try:
        meta, template = parse_prompt_from_file(file_path, prompt_name)
    except Exception as e:
        console.print(f"[red]Error parsing file: {e}[/red]")
        raise typer.Exit(code=1)

    name = meta.get("name")
    if not name:
        console.print("[red]Error: 'name' field missing[/red]")
        raise typer.Exit(code=1)

    prompt_type = meta.get("type", "text")
    description = meta.get("description")
    config = meta.get("config", {})

    with get_db_connection(db_path) as conn:
        version = create_prompt_version(conn, name, template, prompt_type, description, config)
        ver_int = version["version_int"]
        console.print(f"[green]✓[/green] Imported prompt '[bold]{name}[/bold]' version {ver_int}")

        if label:
            set_label(conn, name, label, ver_int)
            console.print(f"[green]✓[/green] Set label '[bold]{label}[/bold]' to version {ver_int}")


@app.command("add")
def add_prompt(
    file: str = typer.Option(..., "--file", "-f", help="Path to .prompt.md or .yaml file"),
    prompt_to_import: str = typer.Option(None, "--prompt", "-p", help="Which prompt to import (for YAML files)"),
    msg: str = typer.Option(None, "--msg", "-m", help="Version message/description"),
    db_path: str = typer.Option(".promptops/prompts.db", "--db", help="Path to database"),
    label: str = typer.Option(None, "--label", "-l", help="Label to set after adding"),
):
    """
    Add a new version of a prompt from a file.
    
    Similar to 'import' but with explicit --file flag and optional message.
    
    Examples:
        promptops prompt add --file greeting.prompt.md --msg "Added personalization"
        promptops prompt add -f prompts.yaml -p stock_market_summary -m "Updated analysis format"
        promptops prompt add -f assistant.prompt.md -m "Fixed tone" -l staging
    """
    if not os.path.exists(file):
        console.print(f"[red]File not found: {file}[/red]")
        raise typer.Exit(code=1)

    try:
        meta, template = parse_prompt_from_file(file, prompt_to_import)
    except Exception as e:
        console.print(f"[red]Error parsing file: {e}[/red]")
        raise typer.Exit(code=1)

    name = meta.get("name")
    if not name:
        console.print("[red]Error: 'name' field missing[/red]")
        raise typer.Exit(code=1)

    prompt_type = meta.get("type", "text")
    # Use message as description if provided, otherwise use file description
    description = msg or meta.get("description")
    config = meta.get("config", {})

    with get_db_connection(db_path) as conn:
        # Check if prompt exists
        existing = get_prompt_by_name(conn, name)
        action = "Updated" if existing else "Created"
        
        version = create_prompt_version(conn, name, template, prompt_type, description, config)
        ver_int = version["version_int"]
        
        console.print(f"[green]✓[/green] {action} prompt '[bold]{name}[/bold]' → version {ver_int}")
        if msg:
            console.print(f"  [dim]Message: {msg}[/dim]")

        if label:
            set_label(conn, name, label, ver_int)
            console.print(f"[green]✓[/green] Set label '[bold]{label}[/bold]' to version {ver_int}")


@app.command("diff")
def diff_prompt(
    file: str = typer.Option(..., "--file", "-f", help="Path to .prompt.md or .yaml file"),
    prompt_name: str = typer.Option(None, "--prompt", "-p", help="Prompt name (for YAML files or to override)"),
    db_path: str = typer.Option(".promptops/prompts.db", "--db", help="Path to database"),
    version: int = typer.Option(None, "--version", "-v", help="Compare against specific version (default: latest)"),
    context: int = typer.Option(3, "--context", "-c", help="Number of context lines"),
):
    """
    Show diff between a file and the database version.
    
    Compares the prompt content in the file against the latest (or specified)
    version in the database.
    
    Examples:
        promptops prompt diff --file greeting.prompt.md
        promptops prompt diff -f prompts.yaml -p stock_market_summary
        promptops prompt diff -f greeting.prompt.md --version 2
    """
    if not os.path.exists(file):
        console.print(f"[red]File not found: {file}[/red]")
        raise typer.Exit(code=1)

    try:
        meta, file_content = parse_prompt_from_file(file, prompt_name)
    except Exception as e:
        console.print(f"[red]Error parsing file: {e}[/red]")
        raise typer.Exit(code=1)

    name = prompt_name or meta.get("name")
    if not name:
        console.print("[red]Error: Could not determine prompt name[/red]")
        raise typer.Exit(code=1)

    with get_db_connection(db_path) as conn:
        # Get database version
        if version:
            db_version = conn.execute(
                """
                SELECT pv.content, pv.version_int 
                FROM prompt_versions pv
                JOIN prompts p ON pv.prompt_id = p.id
                WHERE p.name = ? AND pv.version_int = ?
                """,
                (name, version)
            ).fetchone()
            if not db_version:
                console.print(f"[red]Prompt '{name}' version {version} not found in database[/red]")
                raise typer.Exit(code=1)
        else:
            db_version = get_latest_version(conn, name)
            if not db_version:
                console.print(f"[yellow]Prompt '{name}' not found in database (will be new)[/yellow]")
                console.print("\n[dim]File content:[/dim]")
                console.print(Panel(file_content.strip(), title=f"NEW: {name}", border_style="green"))
                return

        db_content = db_version["content"]
        db_ver_int = db_version["version_int"]

    # Generate diff
    file_lines = file_content.strip().splitlines(keepends=True)
    db_lines = db_content.strip().splitlines(keepends=True)

    diff = list(difflib.unified_diff(
        db_lines,
        file_lines,
        fromfile=f"database (v{db_ver_int})",
        tofile=f"file ({file})",
        n=context,
    ))

    if not diff:
        console.print(f"[green]✓[/green] No changes - file matches database version {db_ver_int}")
        return

    console.print(f"\n[bold]Diff: {name}[/bold] (database v{db_ver_int} → file)\n")
    
    # Color the diff output
    diff_text = "".join(diff)
    colored_lines = []
    for line in diff_text.splitlines():
        if line.startswith("+++"):
            colored_lines.append(f"[bold green]{line}[/bold green]")
        elif line.startswith("---"):
            colored_lines.append(f"[bold red]{line}[/bold red]")
        elif line.startswith("@@"):
            colored_lines.append(f"[cyan]{line}[/cyan]")
        elif line.startswith("+"):
            colored_lines.append(f"[green]{line}[/green]")
        elif line.startswith("-"):
            colored_lines.append(f"[red]{line}[/red]")
        else:
            colored_lines.append(line)
    
    for line in colored_lines:
        console.print(line)
    
    # Summary
    additions = sum(1 for line in diff if line.startswith("+") and not line.startswith("+++"))
    deletions = sum(1 for line in diff if line.startswith("-") and not line.startswith("---"))
    console.print(f"\n[dim]{additions} additions, {deletions} deletions[/dim]")


@app.command("list")
def list_all(
    db_path: str = typer.Option(".promptops/prompts.db", "--db", help="Path to database"),
    verbose: bool = typer.Option(False, "--verbose", "-v", help="Show more details"),
):
    """List all prompts in the database."""
    with get_db_connection(db_path) as conn:
        prompts = list_prompts(conn)
        
        if not prompts:
            console.print("[dim]No prompts found. Import one with: promptops prompt import <file>[/dim]")
            return
        
        if verbose:
            table = Table(title="Prompts")
            table.add_column("Name", style="cyan")
            table.add_column("Type")
            table.add_column("Description")
            table.add_column("Created")
            
            for p in prompts:
                table.add_row(
                    p["name"],
                    p["type"],
                    p.get("description") or "",
                    p.get("created_at", "")[:10] if p.get("created_at") else "",
                )
            console.print(table)
        else:
            for p in prompts:
                desc = f" - {p['description']}" if p.get("description") else ""
                console.print(f"  [cyan]{p['name']}[/cyan] ({p['type']}){desc}")


@app.command("show")
def show_prompt(
    name: str = typer.Argument(..., help="Prompt name"),
    db_path: str = typer.Option(".promptops/prompts.db", "--db", help="Path to database"),
    version: int = typer.Option(None, "--version", "-v", help="Specific version number"),
    label: str = typer.Option(None, "--label", "-l", help="Get version by label (e.g., production)"),
):
    """
    Show a prompt's content.
    
    Examples:
        promptops prompt show greeting                  # Latest version
        promptops prompt show greeting --version 2      # Specific version
        promptops prompt show greeting --label production  # By label
    """
    with get_db_connection(db_path) as conn:
        label_info = ""
        
        if label:
            # Get version by label
            row = conn.execute(
                """
                SELECT p.name, p.type, pv.version_int, pv.content, pv.created_at, pl.label
                FROM prompts p
                JOIN prompt_labels pl ON p.id = pl.prompt_id
                JOIN prompt_versions pv ON pl.prompt_version_id = pv.id
                WHERE p.name = ? AND pl.label = ?
                """,
                (name, label)
            ).fetchone()
            if row:
                label_info = f" @{label}"
        elif version:
            row = conn.execute(
                """
                SELECT p.name, p.type, pv.version_int, pv.content, pv.created_at
                FROM prompts p
                JOIN prompt_versions pv ON p.id = pv.prompt_id
                WHERE p.name = ? AND pv.version_int = ?
                """,
                (name, version)
            ).fetchone()
        else:
            row = get_latest_version(conn, name)
        
        if not row:
            if label:
                console.print(f"[red]Prompt '{name}' with label '{label}' not found[/red]")
            elif version:
                console.print(f"[red]Prompt '{name}' version {version} not found[/red]")
            else:
                console.print(f"[red]Prompt '{name}' not found[/red]")
            raise typer.Exit(code=1)
        
        console.print(f"\n[bold]{row['name']}[/bold] v{row['version_int']}{label_info} ({row['type']})")
        console.print(f"[dim]Created: {row['created_at']}[/dim]\n")
        console.print(Panel(row["content"], border_style="blue"))


@app.command("get")
def get_prompt(
    name: str = typer.Argument(..., help="Prompt name"),
    label: str = typer.Argument("latest", help="Label (e.g., production) or 'latest'"),
    db_path: str = typer.Option(".promptops/prompts.db", "--db", help="Path to database"),
    raw: bool = typer.Option(False, "--raw", "-r", help="Output raw content only (no formatting)"),
):
    """
    Get a prompt by label.
    
    Examples:
        promptops prompt get greeting                    # Latest version
        promptops prompt get greeting production         # Production version
        promptops prompt get greeting staging --raw      # Raw output for piping
    """
    with get_db_connection(db_path) as conn:
        if label == "latest":
            row = get_latest_version(conn, name)
            label_display = "latest"
        else:
            row = conn.execute(
                """
                SELECT p.name, p.type, pv.version_int, pv.content, pv.created_at
                FROM prompts p
                JOIN prompt_labels pl ON p.id = pl.prompt_id
                JOIN prompt_versions pv ON pl.prompt_version_id = pv.id
                WHERE p.name = ? AND pl.label = ?
                """,
                (name, label)
            ).fetchone()
            label_display = label
        
        if not row:
            if label == "latest":
                console.print(f"[red]Prompt '{name}' not found[/red]")
            else:
                console.print(f"[red]Prompt '{name}' with label '{label}' not found[/red]")
            raise typer.Exit(code=1)
        
        if raw:
            # Raw output for piping
            print(row["content"])
        else:
            console.print(f"\n[bold]{row['name']}[/bold] v{row['version_int']} @{label_display}")
            console.print(f"[dim]Created: {row['created_at']}[/dim]\n")
            console.print(Panel(row["content"], border_style="blue"))


@app.command("label")
def set_prompt_label(
    name: str = typer.Argument(..., help="Prompt name"),
    label: str = typer.Argument(..., help="Label name (e.g., production, staging)"),
    version: int = typer.Option(None, "--version", "-v", help="Version to label (default: latest)"),
    db_path: str = typer.Option(".promptops/prompts.db", "--db", help="Path to database"),
):
    """
    Set a label on a prompt version.
    
    Examples:
        promptops prompt label greeting production          # Label latest as production
        promptops prompt label greeting staging --version 2 # Label v2 as staging
    """
    with get_db_connection(db_path) as conn:
        prompt = get_prompt_by_name(conn, name)
        if not prompt:
            console.print(f"[red]Prompt '{name}' not found[/red]")
            raise typer.Exit(code=1)
        
        if version:
            target_version = version
        else:
            latest = get_latest_version(conn, name)
            if not latest:
                console.print(f"[red]No versions found for '{name}'[/red]")
                raise typer.Exit(code=1)
            target_version = latest["version_int"]
        
        try:
            set_label(conn, name, label, target_version)
            console.print(f"[green]✓[/green] Set label '[bold]{label}[/bold]' on {name} v{target_version}")
        except Exception as e:
            console.print(f"[red]Error: {e}[/red]")
            raise typer.Exit(code=1)


@app.command("versions")
def list_versions(
    name: str = typer.Argument(..., help="Prompt name"),
    db_path: str = typer.Option(".promptops/prompts.db", "--db", help="Path to database"),
):
    """List all versions of a prompt."""
    with get_db_connection(db_path) as conn:
        # Check if prompt exists
        prompt = get_prompt_by_name(conn, name)
        if not prompt:
            console.print(f"[red]Prompt '{name}' not found[/red]")
            raise typer.Exit(code=1)
        
        # Get all versions
        versions = conn.execute(
            """
            SELECT pv.version_int, pv.content_hash, pv.created_at, pv.id as version_id
            FROM prompt_versions pv
            WHERE pv.prompt_id = ?
            ORDER BY pv.version_int DESC
            """,
            (prompt["id"],)
        ).fetchall()
        
        # Get labels
        labels = conn.execute(
            """
            SELECT pl.label, pv.version_int
            FROM prompt_labels pl
            JOIN prompt_versions pv ON pl.prompt_version_id = pv.id
            WHERE pl.prompt_id = ?
            """,
            (prompt["id"],)
        ).fetchall()
        
        # Build label lookup
        label_map = {}
        for label in labels:
            v = label["version_int"]
            if v not in label_map:
                label_map[v] = []
            label_map[v].append(label["label"])
        
        if not versions:
            console.print(f"[yellow]No versions found for '{name}'[/yellow]")
            return
        
        console.print(f"\n[bold]{name}[/bold] ({prompt['type']})")
        if prompt.get("description"):
            console.print(f"[dim]{prompt['description']}[/dim]")
        console.print()
        
        table = Table()
        table.add_column("Version", style="cyan")
        table.add_column("Labels")
        table.add_column("Created")
        table.add_column("Hash", style="dim")
        
        for v in versions:
            ver_int = v["version_int"]
            ver_labels = label_map.get(ver_int, [])
            label_str = ", ".join([f"[green]{l}[/green]" for l in ver_labels]) if ver_labels else ""
            created = v["created_at"][:16] if v["created_at"] else ""
            hash_short = v["content_hash"][:8] if v["content_hash"] else ""
            
            table.add_row(f"v{ver_int}", label_str, created, hash_short)
        
        console.print(table)
        console.print(f"\n[dim]Total: {len(versions)} version(s)[/dim]")


@app.command("list-file")
def list_file_prompts(
    file: str = typer.Argument(..., help="Path to .prompt.md or .yaml file"),
):
    """List all prompts defined in a file."""
    if not os.path.exists(file):
        console.print(f"[red]File not found: {file}[/red]")
        raise typer.Exit(code=1)
    
    try:
        names = list_prompts_in_file(file)
        if not names:
            console.print("[yellow]No prompts found in file[/yellow]")
            return
        
        console.print(f"\n[bold]Prompts in {file}:[/bold]\n")
        for name in names:
            console.print(f"  • {name}")
        console.print()
    except Exception as e:
        console.print(f"[red]Error: {e}[/red]")
        raise typer.Exit(code=1)
