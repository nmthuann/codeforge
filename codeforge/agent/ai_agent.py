import os
import json
from openai import OpenAI
from typing import List, Dict, Any, Optional

AGENT_SYSTEM_PROMPT = """You are CodeForge Agent — an expert code generation assistant.

Your job is to:
1. Analyze developer prompts and map them to the best available pattern
2. Extract and transform variables correctly (PascalCase for entities, etc.)
3. Enhance variable context so generated code is production-quality

Available patterns will be passed to you as JSON. You must ALWAYS respond with valid JSON only.
Never add markdown fences or explanations outside the JSON.

Rules:
- Entity names → PascalCase (User, OrderItem, ProductCategory)
- File names → kebab-case (user-service, order-repository)  
- Module names → kebab-case
- Choose the most specific pattern that matches the request
- Confidence 0.9+ means you're certain; below 0.7 means uncertain, explain in reasoning
"""

class AIAgent:
    def __init__(self, api_key: Optional[str] = None, model: str = "gpt-4o-mini", loader: Optional[Any] = None):
        self.client = OpenAI(api_key=api_key or os.getenv("OPENAI_API_KEY"))
        self.model = model
        if not loader:
            from ..engine.loader import PatternLoader
            self.loader = PatternLoader()
        else:
            self.loader = loader

    def plan_from_prompt(self, prompt: str, lang_hint: Optional[str] = None) -> Dict[str, Any]:
        available_patterns = self.loader.list_all()
        
        user_message = f"""
Developer prompt: "{prompt}"
{f"Preferred language: {lang_hint}" if lang_hint else ""}

Available patterns:
{json.dumps(available_patterns, indent=2)}

Respond with JSON matching this exact structure:
{{
  "pattern": "<pattern name from the list>",
  "lang": "<typescript|go|python>",
  "variables": {{ "<varName>": "<value>", ... }},
  "reasoning": "<brief explanation of your choices>",
  "confidence": <0.0-1.0>
}}
"""

        response = self.client.chat.completions.create(
            model=self.model,
            messages=[
                {"role": "system", "content": AGENT_SYSTEM_PROMPT},
                {"role": "user", "content": user_message},
            ],
            temperature=0.2,
            response_format={"type": "json_object"}
        )

        raw = response.choices[0].message.content or "{}"
        return json.loads(raw)

    def enhance_variables(self, pattern: Any, provided_vars: Dict[str, str]) -> Dict[str, Any]:
        user_message = f"""
Pattern: {pattern.data['name']} ({pattern.data['language']})
Architecture: {pattern.data.get('architecture', '-')}
Description: {pattern.data.get('description', '-')}

Variable definitions:
{json.dumps(pattern.data.get('variables', []), indent=2)}

Developer provided:
{json.dumps(provided_vars, indent=2)}

Rules:
{json.dumps(pattern.data.get('rules', {{}}).get('naming', {{}}), indent=2)}

Based on the above:
1. Apply correct naming conventions to all variables
2. Infer any missing optional variables with sensible defaults
3. Return enhanced variables + any suggestions for the developer

Respond with JSON:
{{
  "variables": {{ "<varName>": "<enhanced value>", ... }},
  "suggestions": ["suggestion 1", "suggestion 2"]
}}
"""
        response = self.client.chat.completions.create(
            model=self.model,
            messages=[
                {"role": "system", "content": AGENT_SYSTEM_PROMPT},
                {"role": "user", "content": user_message},
            ],
            temperature=0.1,
            response_format={"type": "json_object"}
        )
        
        raw = response.choices[0].message.content or "{}"
        return json.loads(raw)

    def review_generated(self, files: List[Dict[str, str]], pattern: Any) -> List[str]:
        # limit context size
        files_summary = "\n\n".join(
            f"--- {f['path']} ---\n{f['content'][:800]}"
            for f in files[:5]
        )
        
        user_message = f"""
Review this generated code for pattern "{pattern.data['name']}" ({pattern.data['language']}).
Architecture: {pattern.data.get('architecture', '-')}

Generated files (first 5):
{files_summary}

Return a JSON array of improvement suggestions (max 5):
{{ "suggestions": ["...", "..."] }}
"""
        response = self.client.chat.completions.create(
            model=self.model,
            messages=[
                {"role": "system", "content": AGENT_SYSTEM_PROMPT},
                {"role": "user", "content": user_message},
            ],
            temperature=0.3,
            response_format={"type": "json_object"}
        )
        
        raw = response.choices[0].message.content or '{"suggestions":[]}'
        result = json.loads(raw)
        return result.get("suggestions", [])
        
