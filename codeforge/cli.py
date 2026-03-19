"""
CLI Interface for CodeForge
Commands: generate, list, validate, agent
"""
import click
from rich.console import Console
from rich.table import Table
from rich.panel import Panel
from rich import print as rprint

from .engine.generator import CodeGenerator
from .engine.loader import PatternLoader
from .agent.ai_agent import AIAgent

console = Console()


@click.group()
@click.version_option(version="0.1.0", prog_name="codeforge")
def cli():
    """
    ╔═══════════════════════════════════╗
    ║  CodeForge - Code Generation CLI  ║
    ║  Pattern-based AI code generator  ║
    ╚═══════════════════════════════════╝
    
    Generate source code from predefined patterns.
    Supports TypeScript, Go, Python with multiple architectures.
    """
    pass


@cli.command()
@click.argument("pattern_name")
@click.option("--lang", "-l", required=True, 
              type=click.Choice(["typescript", "go", "python"]),
              help="Target programming language")
@click.option("--output", "-o", default="./output",
              help="Output directory (default: ./output)")
@click.option("--var", "-v", multiple=True, metavar="KEY=VALUE",
              help="Template variables (e.g. -v entity=User -v module=auth)")
@click.option("--dry-run", is_flag=True,
              help="Preview files without writing")
@click.option("--ai", is_flag=True,
              help="Use AI to enhance generated code")
def generate(pattern_name, lang, output, var, dry_run, ai):
    """Generate code from a pattern.
    
    \b
    Examples:
      codeforge generate clean-service --lang typescript -v entity=User -v module=auth
      codeforge generate rest-api --lang go -v service=OrderService
      codeforge generate fastapi --lang python -v model=Product
    """
    console.print(Panel.fit(
        f"[bold cyan]Generating[/bold cyan] [yellow]{pattern_name}[/yellow] "
        f"([green]{lang}[/green])",
        border_style="cyan"
    ))
    
    # Parse variables
    variables = {}
    for v in var:
        if "=" in v:
            key, val = v.split("=", 1)
            variables[key.strip()] = val.strip()
    
    # Load pattern
    loader = PatternLoader()
    pattern = loader.load(pattern_name, lang)
    
    if not pattern:
        console.print(f"[red]✗ Pattern '[bold]{pattern_name}[/bold]' not found for {lang}[/red]")
        console.print("\n[dim]Run [bold]codeforge list[/bold] to see available patterns[/dim]")
        raise SystemExit(1)
    
    # Validate required variables
    missing = pattern.get_missing_vars(variables)
    if missing:
        console.print(f"[red]✗ Missing required variables:[/red]")
        for m in missing:
            console.print(f"  [yellow]--var {m}=<value>[/yellow]")
        raise SystemExit(1)
    
    # AI enhancement
    if ai:
        agent = AIAgent()
        console.print("[dim]🤖 AI agent analyzing pattern...[/dim]")
        variables = agent.enhance_variables(pattern, variables)
    
    # Generate
    generator = CodeGenerator(dry_run=dry_run)
    result = generator.generate(pattern, variables, output)
    
    if dry_run:
        console.print("\n[bold yellow]DRY RUN - Files that would be created:[/bold yellow]")
        for f in result.files:
            console.print(f"  [cyan]📄 {f.path}[/cyan] [dim]({f.size} chars)[/dim]")
    else:
        console.print(f"\n[bold green]✓ Generated {len(result.files)} files → {output}[/bold green]")
        for f in result.files:
            console.print(f"  [green]✓[/green] [cyan]{f.path}[/cyan]")
    
    # Show next steps
    if not dry_run and pattern.data.get("next_steps"):
        console.print("\n[bold]Next steps:[/bold]")
        for step in pattern.data["next_steps"]:
            console.print(f"  [dim]→[/dim] {step}")


@cli.command("list")
@click.option("--lang", "-l", 
              type=click.Choice(["typescript", "go", "python", "all"]),
              default="all",
              help="Filter by language")
def list_patterns(lang):
    """List all available patterns.
    
    \b
    Examples:
      codeforge list
      codeforge list --lang typescript
    """
    loader = PatternLoader()
    patterns = loader.list_all()
    
    table = Table(title="Available Patterns", border_style="cyan")
    table.add_column("Pattern", style="bold yellow")
    table.add_column("Language", style="green")
    table.add_column("Architecture", style="cyan")
    table.add_column("Description", style="white")
    table.add_column("Variables", style="dim")
    
    for p in patterns:
        if lang != "all" and p["lang"] != lang:
            continue
        table.add_row(
            p["name"],
            p["lang"],
            p.get("architecture", "-"),
            p.get("description", ""),
            ", ".join(p.get("required_vars", []))
        )
    
    console.print(table)


@cli.command()
@click.argument("pattern_file")
def validate(pattern_file):
    """Validate a pattern YAML file.
    
    \b
    Examples:
      codeforge validate patterns/typescript/clean-service/pattern.yaml
    """
    from .validator.schema import PatternValidator
    
    validator = PatternValidator()
    result = validator.validate_file(pattern_file)
    
    if result.valid:
        console.print(f"[green]✓ Pattern is valid[/green]")
        console.print(f"  [dim]Files: {result.file_count}, Variables: {result.var_count}[/dim]")
    else:
        console.print(f"[red]✗ Validation failed:[/red]")
        for err in result.errors:
            console.print(f"  [red]• {err}[/red]")
        raise SystemExit(1)


@cli.command()
@click.argument("prompt")
@click.option("--lang", "-l",
              type=click.Choice(["typescript", "go", "python"]),
              help="Preferred language (AI will suggest if not set)")
@click.option("--output", "-o", default="./output", help="Output directory")
def ask(prompt, lang, output):
    """Let AI agent analyze prompt and generate code.
    
    \b
    Examples:
      codeforge ask "Create a REST API for user management in Go"
      codeforge ask "TypeScript clean architecture service for orders" --lang typescript
    """
    console.print(Panel.fit(
        f"[bold magenta]🤖 AI Agent Mode[/bold magenta]\n[dim]{prompt}[/dim]",
        border_style="magenta"
    ))
    
    agent = AIAgent()
    with console.status("[bold magenta]Analyzing prompt...[/bold magenta]"):
        plan = agent.plan_from_prompt(prompt, lang_hint=lang)
    
    console.print(f"\n[bold]AI Plan:[/bold]")
    console.print(f"  Pattern: [yellow]{plan['pattern']}[/yellow]")
    console.print(f"  Language: [green]{plan['lang']}[/green]")
    console.print(f"  Variables: {plan['variables']}")
    
    if click.confirm("\nProceed with this plan?", default=True):
        loader = PatternLoader()
        pattern = loader.load(plan["pattern"], plan["lang"])
        
        if not pattern:
            console.print(f"[red]Pattern not found. Try: codeforge list[/red]")
            raise SystemExit(1)
        
        generator = CodeGenerator()
        result = generator.generate(pattern, plan["variables"], output)
        
        console.print(f"\n[bold green]✓ Generated {len(result.files)} files → {output}[/bold green]")
        for f in result.files:
            console.print(f"  [green]✓[/green] [cyan]{f.path}[/cyan]")


@cli.command()
@click.argument("pattern_name")
@click.option("--lang", "-l", required=True,
              type=click.Choice(["typescript", "go", "python"]))
def info(pattern_name, lang):
    """Show detailed info about a pattern.
    
    \b
    Examples:
      codeforge info clean-service --lang typescript
    """
    loader = PatternLoader()
    pattern = loader.load(pattern_name, lang)
    
    if not pattern:
        console.print(f"[red]Pattern not found[/red]")
        raise SystemExit(1)
    
    d = pattern.data
    console.print(Panel(
        f"[bold yellow]{d['name']}[/bold yellow] ([green]{d['language']}[/green])\n\n"
        f"[bold]Architecture:[/bold] {d.get('architecture', '-')}\n"
        f"[bold]Description:[/bold] {d.get('description', '-')}\n\n"
        f"[bold]Required Variables:[/bold]\n" +
        "\n".join(f"  [cyan]{v['name']}[/cyan]: {v.get('description','')} "
                  f"[dim](e.g. {v.get('example','')})[/dim]"
                  for v in d.get("variables", [])),
        title="Pattern Info",
        border_style="yellow"
    ))
    
    console.print(f"\n[bold]Files to be generated:[/bold]")
    for f in d.get("files", []):
        console.print(f"  [cyan]{f['path']}[/cyan]")
