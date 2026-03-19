import OpenAI from "openai";
import {
  AgentPlan,
  AgentEnhancement,
  LoadedPattern,
  SupportedLanguage,
} from "../types/index.js";
import { PatternLoader } from "../engine/loader.js";

// ── System prompt for the agent ───────────────────────────────

const AGENT_SYSTEM_PROMPT = `You are CodeForge Agent — an expert code generation assistant.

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
`;

// ── AIAgent ───────────────────────────────────────────────────

export class AIAgent {
  private client: OpenAI;
  private loader: PatternLoader;
  private model: string;

  constructor(opts: { apiKey?: string; model?: string; loader?: PatternLoader } = {}) {
    this.client = new OpenAI({
      apiKey: opts.apiKey ?? process.env.OPENAI_API_KEY,
    });
    this.model = opts.model ?? "gpt-4o-mini";
    this.loader = opts.loader ?? new PatternLoader();
  }

  /**
   * Given a free-form developer prompt, produce a complete generation plan.
   * The agent selects the best pattern + extracts all variables.
   */
  async planFromPrompt(
    prompt: string,
    langHint?: SupportedLanguage
  ): Promise<AgentPlan> {
    const availablePatterns = this.loader.listAll();

    const userMessage = `
Developer prompt: "${prompt}"
${langHint ? `Preferred language: ${langHint}` : ""}

Available patterns:
${JSON.stringify(availablePatterns, null, 2)}

Respond with JSON matching this exact structure:
{
  "pattern": "<pattern name from the list>",
  "lang": "<typescript|go|python>",
  "variables": { "<varName>": "<value>", ... },
  "reasoning": "<brief explanation of your choices>",
  "confidence": <0.0-1.0>
}
`;

    const response = await this.client.chat.completions.create({
      model: this.model,
      messages: [
        { role: "system", content: AGENT_SYSTEM_PROMPT },
        { role: "user", content: userMessage },
      ],
      temperature: 0.2,   // low temp = more deterministic pattern matching
      response_format: { type: "json_object" },
    });

    const raw = response.choices[0].message.content ?? "{}";
    const plan = JSON.parse(raw) as AgentPlan;
    return plan;
  }

  /**
   * Given a loaded pattern + initial variables,
   * let the AI fill in or improve missing context.
   */
  async enhanceVariables(
    pattern: LoadedPattern,
    providedVars: Record<string, string>
  ): Promise<AgentEnhancement> {
    const userMessage = `
Pattern: ${pattern.data.name} (${pattern.data.language})
Architecture: ${pattern.data.architecture}
Description: ${pattern.data.description}

Variable definitions:
${JSON.stringify(pattern.data.variables, null, 2)}

Developer provided:
${JSON.stringify(providedVars, null, 2)}

Rules:
${JSON.stringify(pattern.data.rules.naming, null, 2)}

Based on the above:
1. Apply correct naming conventions to all variables
2. Infer any missing optional variables with sensible defaults
3. Return enhanced variables + any suggestions for the developer

Respond with JSON:
{
  "variables": { "<varName>": "<enhanced value>", ... },
  "suggestions": ["suggestion 1", "suggestion 2"]
}
`;

    const response = await this.client.chat.completions.create({
      model: this.model,
      messages: [
        { role: "system", content: AGENT_SYSTEM_PROMPT },
        { role: "user", content: userMessage },
      ],
      temperature: 0.1,
      response_format: { type: "json_object" },
    });

    const raw = response.choices[0].message.content ?? "{}";
    return JSON.parse(raw) as AgentEnhancement;
  }

  /**
   * Ask the AI to review generated code and return improvement suggestions.
   */
  async reviewGenerated(
    files: Array<{ path: string; content: string }>,
    pattern: LoadedPattern
  ): Promise<string[]> {
    const filesSummary = files
      .slice(0, 5)  // limit context size
      .map((f) => `--- ${f.path} ---\n${f.content.slice(0, 800)}`)
      .join("\n\n");

    const userMessage = `
Review this generated code for pattern "${pattern.data.name}" (${pattern.data.language}).
Architecture: ${pattern.data.architecture}

Generated files (first 5):
${filesSummary}

Return a JSON array of improvement suggestions (max 5):
{ "suggestions": ["...", "..."] }
`;

    const response = await this.client.chat.completions.create({
      model: this.model,
      messages: [
        { role: "system", content: AGENT_SYSTEM_PROMPT },
        { role: "user", content: userMessage },
      ],
      temperature: 0.3,
      response_format: { type: "json_object" },
    });

    const raw = response.choices[0].message.content ?? '{"suggestions":[]}';
    const result = JSON.parse(raw) as { suggestions: string[] };
    return result.suggestions;
  }
}
