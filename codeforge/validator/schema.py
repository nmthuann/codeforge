import os
import yaml
from typing import List, Dict, Any, Optional

class ValidationResult:
    def __init__(self, valid: bool, errors: List[str], warnings: List[str], file_count: int, var_count: int):
        self.valid = valid
        self.errors = errors
        self.warnings = warnings
        self.file_count = file_count
        self.var_count = var_count

class PatternValidator:
    def validate_file(self, file_path: str) -> ValidationResult:
        if not os.path.exists(file_path):
            return ValidationResult(False, [f"File not found: {file_path}"], [], 0, 0)

        try:
            with open(file_path, "r", encoding="utf-8") as f:
                data = yaml.safe_load(f)
        except Exception as e:
            return ValidationResult(False, [f"YAML parse error: {str(e)}"], [], 0, 0)

        return self.validate_data(data)

    def validate_data(self, data: Any) -> ValidationResult:
        errors = []
        warnings = []
        
        if not isinstance(data, dict):
            return ValidationResult(False, ["Pattern data must be a dictionary"], [], 0, 0)

        # Basic required fields
        required_fields = ["name", "language", "architecture", "description", "version", "variables", "files"]
        for field in required_fields:
            if field not in data:
                errors.append(f"Missing required field: {field}")

        # Basic type checks
        if "variables" in data and not isinstance(data["variables"], list):
            errors.append("'variables' must be a list")
        if "files" in data and not isinstance(data["files"], list):
            errors.append("'files' must be a list")

        if errors:
            return ValidationResult(False, errors, warnings, 0, 0)

        # Soft warnings
        if not data.get("author"):
            warnings.append("Missing 'author' field")
        if not data.get("next_steps"):
            warnings.append("No 'next_steps' provided")

        return ValidationResult(
            True, [], warnings, len(data.get("files", [])), len(data.get("variables", []))
        )
