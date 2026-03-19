import * as fs from "fs";
import * as path from "path";
import OpenAI from "openai";
import chalk from "chalk";

export interface RefactorSuggestion {
  pattern: string;
  language: string;
  confidence: number;
  reasoning: string;
  detectedEntities: string[];
  suggestedVars: Record<string, string>;
  gaps: string[];           // what the current code is missing vs the pattern
  actions: RefactorAction[];
}

export interface RefactorAction {
  type: "create" | "modify" | "rename" | "move";
  file: string;
  description: string;
  priority: "high" | "medium" | "low";
}

// ── File scanner ──────────────────────────────────────────────

function readSourceFiles(
  dir: string,
  maxFiles = 20,
  maxCharsPerFile = 1500
): Array<{ path: string; content: string }> {
  const results: Array<{ path: string; content: string }> = [];
  const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "__pycache__", ".venv", "vendor"]);
  const CODE_EXTS = new Set([".ts", ".js", ".go", ".py", ".tsx", ".jsx"]);

  function walk(current: string) {
    if (results.length >= maxFiles) return;
    for (const entry of fs.readdirSync(current)) {
      if (results.length >= maxFiles) return;
      if (SKIP_DIRS.has(entry)) continue;
      const full = path.join(current, entry);
      const stat = fs.statSync(full);
      if (stat.isDirectory()) {
        walk(full);
      } else if (CODE_EXTS.has(path.extname(entry))) {
        const raw = fs.readFileSync(full, "utf-8");
        results.push({
          path: path.relative(dir, full),
          content: raw.slice(0, maxCharsPerFile),
        });
      }
    }
  }

  walk(dir);
  return results;
}

// ── RefactorAnalyzer ──────────────────────────────────────────

export class RefactorAnalyzer {
  private client: OpenAI;
  private model: string;

  constructor(opts: { apiKey?: string; model?: string } = {}) {
    this.client = new OpenAI({ apiKey: opts.apiKey ?? process.env.OPENAI_API_KEY });
    this.model = opts.model ?? "gpt-4o-mini";
  }

  async analyze(
    sourceDir: string,
    availablePatterns: Array<{ name: string; lang: string; architecture: string; description: string }>
  ): Promise<RefactorSuggestion> {
    const files = readSourceFiles(sourceDir);

    if (files.length === 0) {
      throw new Error(`No source files found in: ${sourceDir}`);
    }

    const filesSummary = files
      .map((f) => `--- ${f.path} ---\n${f.content}`)
      .join("\n\n");

    const prompt = `
You are a senior software architect reviewing existing source code.
Analyze the code and suggest which CodeForge pattern would best organize/refactor it.

Available patterns:
${JSON.stringify(availablePatterns, null, 2)}

Source code to analyze (${files.length} files):
${filesSummary}

Respond with JSON only:
{
  "pattern": "<best matching pattern name>",
  "language": "<detected language: typescript|go|python>",
  "confidence": <0.0-1.0>,
  "reasoning": "<why this pattern fits>",
  "detectedEntities": ["<entity names found in code>"],
  "suggestedVars": { "<varName>": "<suggested value>" },
  "gaps": ["<what the current code is missing vs the pattern>"],
  "actions": [
    {
      "type": "create|modify|rename|move",
      "file": "<file path>",
      "description": "<what to do>",
      "priority": "high|medium|low"
    }
  ]
}
`;

    const response = await this.client.chat.completions.create({
      model: this.model,
      messages: [
        {
          role: "system",
          content: "You are a software architecture expert. Respond only with valid JSON.",
        },
        { role: "user", content: prompt },
      ],
      temperature: 0.2,
      response_format: { type: "json_object" },
    });

    const raw = response.choices[0].message.content ?? "{}";
    return JSON.parse(raw) as RefactorSuggestion;
  }

  /** Generate a migration plan as markdown */
  buildMigrationReport(suggestion: RefactorSuggestion, sourceDir: string): string {
    const lines: string[] = [
      `# Refactor Report`,
      ``,
      `**Source:** \`${sourceDir}\``,
      `**Suggested pattern:** \`${suggestion.pattern}\` (${suggestion.language})`,
      `**Confidence:** ${Math.round(suggestion.confidence * 100)}%`,
      ``,
      `## Analysis`,
      ``,
      suggestion.reasoning,
      ``,
      `## Detected Entities`,
      ``,
      suggestion.detectedEntities.map((e) => `- \`${e}\``).join("\n"),
      ``,
      `## Suggested Variables`,
      ``,
      Object.entries(suggestion.suggestedVars)
        .map(([k, v]) => `- \`${k}\` = \`${v}\``)
        .join("\n"),
      ``,
      `## Gaps (what's missing vs the pattern)`,
      ``,
      suggestion.gaps.map((g) => `- ${g}`).join("\n"),
      ``,
      `## Recommended Actions`,
      ``,
    ];

    const byPriority = {
      high: suggestion.actions.filter((a) => a.priority === "high"),
      medium: suggestion.actions.filter((a) => a.priority === "medium"),
      low: suggestion.actions.filter((a) => a.priority === "low"),
    };

    for (const [priority, actions] of Object.entries(byPriority)) {
      if (actions.length === 0) continue;
      lines.push(`### ${priority.charAt(0).toUpperCase() + priority.slice(1)} Priority`);
      lines.push(``);
      for (const a of actions) {
        lines.push(`- **[${a.type.toUpperCase()}]** \`${a.file}\` — ${a.description}`);
      }
      lines.push(``);
    }

    lines.push(
      `## Quick Start`,
      ``,
      `Run CodeForge to generate the target structure:`,
      ``,
      "```bash",
      `codeforge generate ${suggestion.pattern} --lang ${suggestion.language} \\`,
      Object.entries(suggestion.suggestedVars)
        .map(([k, v]) => `  -v ${k}=${v}`)
        .join(" \\\n"),
      "```",
    );

    return lines.join("\n");
  }

  /** Print suggestion to terminal in a readable way */
  printSuggestion(suggestion: RefactorSuggestion): void {
    const bar = (c: number) => {
      const filled = Math.round(c * 10);
      return (
        chalk.cyan("█".repeat(filled)) +
        chalk.dim("░".repeat(10 - filled)) +
        ` ${Math.round(c * 100)}%`
      );
    };

    console.log(chalk.bold("\n  Refactor Analysis\n"));
    console.log(`  ${chalk.bold("Pattern:")}    ${chalk.yellow(suggestion.pattern)}`);
    console.log(`  ${chalk.bold("Language:")}   ${chalk.green(suggestion.language)}`);
    console.log(`  ${chalk.bold("Confidence:")} ${bar(suggestion.confidence)}`);
    console.log(`\n  ${chalk.bold("Reasoning:")}`);
    console.log(`  ${chalk.dim(suggestion.reasoning)}`);

    if (suggestion.detectedEntities.length) {
      console.log(`\n  ${chalk.bold("Entities detected:")} ${suggestion.detectedEntities.map((e) => chalk.cyan(e)).join(", ")}`);
    }

    if (Object.keys(suggestion.suggestedVars).length) {
      console.log(`\n  ${chalk.bold("Suggested variables:")}`);
      for (const [k, v] of Object.entries(suggestion.suggestedVars)) {
        console.log(`    ${chalk.yellow(k)} = ${chalk.green(v)}`);
      }
    }

    if (suggestion.gaps.length) {
      console.log(`\n  ${chalk.bold("Gaps (missing vs pattern):")}`);
      suggestion.gaps.forEach((g) => console.log(`    ${chalk.dim("•")} ${g}`));
    }

    if (suggestion.actions.length) {
      console.log(`\n  ${chalk.bold("Recommended actions:")}`);
      const colors = { high: chalk.red, medium: chalk.yellow, low: chalk.dim };
      for (const a of suggestion.actions) {
        const col = colors[a.priority] ?? chalk.white;
        console.log(
          `    ${col(`[${a.priority.toUpperCase()}]`)} ${chalk.cyan(`[${a.type}]`)} ${a.file} — ${chalk.dim(a.description)}`
        );
      }
    }
  }
}
