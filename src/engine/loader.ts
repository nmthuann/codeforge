import * as fs from "fs";
import * as path from "path";
import * as yaml from "js-yaml";
import {
  PatternData,
  LoadedPattern,
  SupportedLanguage,
} from "../types/index.js";

// ── helpers ───────────────────────────────────────────────────

function applyTransform(value: string, transform: string): string {
  const words = value
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[-_]/g, " ")
    .split(" ")
    .filter(Boolean);

  switch (transform) {
    case "PascalCase":
      return words.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join("");
    case "camelCase": {
      const [first, ...rest] = words;
      return (
        first.toLowerCase() +
        rest.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join("")
      );
    }
    case "kebab-case":
      return words.map((w) => w.toLowerCase()).join("-");
    case "snake_case":
      return words.map((w) => w.toLowerCase()).join("_");
    case "UPPER_CASE":
      return words.map((w) => w.toUpperCase()).join("_");
    default:
      return value;
  }
}

// ── PatternLoader ─────────────────────────────────────────────

export class PatternLoader {
  private patternsRoot: string;

  constructor(patternsRoot?: string) {
    // Default: look for ./patterns relative to project root
    this.patternsRoot =
      patternsRoot ??
      path.resolve(process.cwd(), "patterns");
  }

  /** Load a single named pattern for a given language */
  load(patternName: string, lang: SupportedLanguage): LoadedPattern | null {
    const patternDir = path.join(this.patternsRoot, lang, patternName);
    const yamlPath = path.join(patternDir, "pattern.yaml");

    if (!fs.existsSync(yamlPath)) return null;

    const raw = fs.readFileSync(yamlPath, "utf-8");
    const data = yaml.load(raw) as PatternData;

    const templateDir = path.join(patternDir, "templates");

    return {
      data,
      templateDir,
      patternDir,
      getMissingVars(provided: Record<string, string>): string[] {
        return data.variables
          .filter((v) => v.required !== false && !(v.name in provided))
          .map((v) => v.name);
      },
    };
  }

  /** List all patterns across all languages */
  listAll(): Array<{
    name: string;
    lang: string;
    architecture: string;
    description: string;
    required_vars: string[];
  }> {
    const results: ReturnType<typeof this.listAll> = [];

    if (!fs.existsSync(this.patternsRoot)) return results;

    for (const lang of fs.readdirSync(this.patternsRoot)) {
      const langDir = path.join(this.patternsRoot, lang);
      if (!fs.statSync(langDir).isDirectory()) continue;

      for (const patternName of fs.readdirSync(langDir)) {
        const yamlPath = path.join(langDir, patternName, "pattern.yaml");
        if (!fs.existsSync(yamlPath)) continue;

        try {
          const data = yaml.load(fs.readFileSync(yamlPath, "utf-8")) as PatternData;
          results.push({
            name: data.name,
            lang: data.language,
            architecture: data.architecture ?? "-",
            description: data.description ?? "",
            required_vars: data.variables
              .filter((v) => v.required !== false)
              .map((v) => v.name),
          });
        } catch {
          // skip malformed patterns
        }
      }
    }
    return results;
  }

  /** Resolve template variables including transforms */
  resolveVariables(
    data: PatternData,
    provided: Record<string, string>
  ): Record<string, string> {
    const resolved: Record<string, string> = { ...provided };

    for (const varDef of data.variables) {
      const raw = provided[varDef.name];
      if (!raw) continue;

      // Store original
      resolved[varDef.name] = raw;

      // Auto-generate case variants (always available in templates)
      const words = raw
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .replace(/[-_]/g, " ")
        .split(" ")
        .filter(Boolean);

      resolved[`${varDef.name}_pascal`] = words
        .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
        .join("");
      resolved[`${varDef.name}_camel`] =
        words[0].toLowerCase() +
        words
          .slice(1)
          .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
          .join("");
      resolved[`${varDef.name}_kebab`] = words.map((w) => w.toLowerCase()).join("-");
      resolved[`${varDef.name}_snake`] = words.map((w) => w.toLowerCase()).join("_");
      resolved[`${varDef.name}_upper`] = words.map((w) => w.toUpperCase()).join("_");

      // Apply declared transform as default
      if (varDef.transform) {
        resolved[varDef.name] = applyTransform(raw, varDef.transform);
      }
    }

    return resolved;
  }
}
