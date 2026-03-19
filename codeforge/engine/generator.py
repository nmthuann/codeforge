import os
from pathlib import Path
from typing import List, Dict, Any, Optional
from jinja2 import Environment, FileSystemLoader, Template

class GeneratedFile:
    def __init__(self, path: str, content: str):
        self.path = path
        self.content = content
        self.size = len(content)

class GenerationResult:
    def __init__(self, files: List[GeneratedFile], pattern: str, language: str, output_dir: str, dry_run: bool, next_steps: List[str]):
        self.files = files
        self.pattern = pattern
        self.language = language
        self.output_dir = output_dir
        self.dry_run = dry_run
        self.next_steps = next_steps

class CodeGenerator:
    def __init__(self, dry_run: bool = False, loader: Optional[Any] = None):
        self.dry_run = dry_run
        if not loader:
            from .loader import PatternLoader
            self.loader = PatternLoader()
        else:
            self.loader = loader

    def generate(self, pattern: Any, variables: Dict[str, str], output_dir: str) -> GenerationResult:
        # Resolve all variable transforms/variants
        resolved = self.loader.resolve_variables(pattern.data, variables)
        
        # We'll use Jinja2 for generation, but we'll try to support Handlebars-like syntax
        # because the templates are .hbs
        # Jinja2 already supports {{var}} which is mostly what's needed.
        # For path templates, we can use simple string formatting or Jinja2 as well.
        
        env = Environment(loader=FileSystemLoader(pattern.template_dir))
        
        generated_files = []
        
        for file_def in pattern.data.get("files", []):
            # 1. Render the output path (may contain {{variables}})
            path_tmpl = Template(file_def["path"])
            rendered_path = path_tmpl.render(resolved)
            
            # 2. Render template content
            template_name = file_def["template"]
            try:
                template = env.get_template(template_name)
                content = template.render(resolved)
            except Exception as e:
                print(f"⚠ Warning: Could not render template {template_name}: {e}")
                continue
                
            generated_files.append(GeneratedFile(rendered_path, content))
            
            # 3. Write to disk
            if not self.dry_run:
                full_path = Path(output_dir) / rendered_path
                full_path.parent.mkdir(parents=True, exist_ok=True)
                with open(full_path, "w", encoding="utf-8") as f:
                    f.write(content)
                    
        # Render next_steps variables
        rendered_next_steps = []
        for step in pattern.data.get("next_steps", []):
            step_tmpl = Template(step)
            rendered_next_steps.append(step_tmpl.render(resolved))
            
        return GenerationResult(
            files=generated_files,
            pattern=pattern.data.get("name", "unknown"),
            language=pattern.data.get("language", "unknown"),
            output_dir=output_dir,
            dry_run=self.dry_run,
            next_steps=rendered_next_steps
        )
