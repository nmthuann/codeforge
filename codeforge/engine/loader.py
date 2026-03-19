import os
import yaml
from pathlib import Path
from typing import List, Dict, Any, Optional

def apply_transform(value: str, transform: str) -> str:
    # Basic word splitting
    import re
    words = re.findall(r'[A-Z]?[a-z]+|[A-Z]+(?=[A-Z][a-z]|$)|[0-9]+', value)
    if not words:
        words = [value]

    if transform == "PascalCase":
        return "".join(w.capitalize() for w in words)
    elif transform == "camelCase":
        if not words: return value
        return words[0].lower() + "".join(w.capitalize() for w in words[1:])
    elif transform == "kebab-case":
        return "-".join(w.lower() for w in words)
    elif transform == "snake_case":
        return "_".join(w.lower() for w in words)
    elif transform == "UPPER_CASE":
        return "_".join(w.upper() for w in words)
    return value

class LoadedPattern:
    def __init__(self, data: Dict[str, Any], template_dir: str, pattern_dir: str):
        self.data = data
        self.template_dir = template_dir
        self.pattern_dir = pattern_dir

    def get_missing_vars(self, provided: Dict[str, str]) -> List[str]:
        return [
            v['name'] for v in self.data.get('variables', [])
            if v.get('required', True) and v['name'] not in provided
        ]

class PatternLoader:
    def __init__(self, patterns_root: Optional[str] = None):
        if patterns_root:
            self.patterns_root = Path(patterns_root)
        else:
            self.patterns_root = Path.cwd() / "patterns"

    def load(self, pattern_name: str, lang: str) -> Optional[LoadedPattern]:
        pattern_dir = self.patterns_root / lang / pattern_name
        yaml_path = pattern_dir / "pattern.yaml"

        if not yaml_path.exists():
            return None

        with open(yaml_path, 'r', encoding='utf-8') as f:
            data = yaml.safe_load(f)

        template_dir = str(pattern_dir / "templates")
        return LoadedPattern(data, template_dir, str(pattern_dir))

    def list_all(self) -> List[Dict[str, Any]]:
        results = []
        if not self.patterns_root.exists():
            return results

        for lang_dir in self.patterns_root.iterdir():
            if not lang_dir.is_dir():
                continue
            
            # Handle the malformed "{typescript" folder if it exists
            if lang_dir.name.startswith("{"):
                continue

            for pattern_dir in lang_dir.iterdir():
                if not pattern_dir.is_dir():
                    continue
                
                yaml_path = pattern_dir / "pattern.yaml"
                if not yaml_path.exists():
                    continue

                try:
                    with open(yaml_path, 'r', encoding='utf-8') as f:
                        data = yaml.safe_load(f)
                    
                    results.append({
                        "name": data.get("name", pattern_dir.name),
                        "lang": data.get("language", lang_dir.name),
                        "architecture": data.get("architecture", "-"),
                        "description": data.get("description", ""),
                        "required_vars": [
                            v["name"] for v in data.get("variables", [])
                            if v.get("required", True)
                        ]
                    })
                except Exception:
                    continue
        return results

    def resolve_variables(self, data: Dict[str, Any], provided: Dict[str, str]) -> Dict[str, str]:
        resolved = provided.copy()
        import re

        for var_def in data.get("variables", []):
            name = var_def["name"]
            raw = provided.get(name)
            if not raw:
                continue

            # Auto-generate case variants
            words = re.findall(r'[A-Z]?[a-z]+|[A-Z]+(?=[A-Z][a-z]|$)|[0-9]+', raw)
            if not words:
                words = [raw]

            resolved[f"{name}_pascal"] = "".join(w.capitalize() for w in words)
            resolved[f"{name}_camel"] = words[0].lower() + "".join(w.capitalize() for w in words[1:]) if words else raw
            resolved[f"{name}_kebab"] = "-".join(w.lower() for w in words)
            resolved[f"{name}_snake"] = "_".join(w.lower() for w in words)
            resolved[f"{name}_upper"] = "_".join(w.upper() for w in words)

            # Apply declared transform
            transform = var_def.get("transform")
            if transform:
                resolved[name] = apply_transform(raw, transform)

        return resolved
