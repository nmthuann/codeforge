import * as fs from "fs";
import * as path from "path";
import Handlebars from "handlebars";
import {
  LoadedPattern,
  GeneratedFile,
  GenerationResult,
} from "../types/index.js";
import { PatternLoader } from "./loader.js";

// ── Register Handlebars helpers ───────────────────────────────

Handlebars.registerHelper("PascalCase", (str: string) =>
  str
    .replace(/[-_](.)/g, (_, c) => c.toUpperCase())
    .replace(/^(.)/, (c) => c.toUpperCase())
);
Handlebars.registerHelper("camelCase", (str: string) =>
  str
    .replace(/[-_](.)/g, (_, c) => c.toUpperCase())
    .replace(/^(.)/, (c) => c.toLowerCase())
);
Handlebars.registerHelper("kebabCase", (str: string) =>
  str.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase()
);
Handlebars.registerHelper("snakeCase", (str: string) =>
  str.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase()
);
Handlebars.registerHelper("upperCase", (str: string) => str.toUpperCase());
Handlebars.registerHelper("lowerCase", (str: string) => str.toLowerCase());
Handlebars.registerHelper("eq", (a: unknown, b: unknown) => a === b);

// ── Generator ─────────────────────────────────────────────────

export class CodeGenerator {
  private dryRun: boolean;
  private loader: PatternLoader;

  constructor(opts: { dryRun?: boolean; loader?: PatternLoader } = {}) {
    this.dryRun = opts.dryRun ?? false;
    this.loader = opts.loader ?? new PatternLoader();
  }

  generate(
    pattern: LoadedPattern,
    variables: Record<string, string>,
    outputDir: string
  ): GenerationResult {
    // Resolve all variable transforms/variants
    const resolved = this.loader.resolveVariables(pattern.data, variables);

    const generatedFiles: GeneratedFile[] = [];

    for (const fileDef of pattern.data.files) {
      // 1. Render the output path (may contain {{variables}})
      const pathTemplate = Handlebars.compile(fileDef.path);
      const renderedPath = pathTemplate(resolved);

      // 2. Load template source
      const templatePath = path.join(pattern.templateDir, fileDef.template);
      if (!fs.existsSync(templatePath)) {
        console.warn(`⚠ Template not found: ${templatePath} – skipping`);
        continue;
      }
      const templateSource = fs.readFileSync(templatePath, "utf-8");

      // 3. Render template content
      const contentTemplate = Handlebars.compile(templateSource, {
        noEscape: true,   // code templates must not HTML-escape
      });
      const content = contentTemplate(resolved);

      generatedFiles.push({
        path: renderedPath,
        content,
        size: content.length,
      });

      // 4. Write to disk (unless dry-run)
      if (!this.dryRun) {
        const fullPath = path.join(outputDir, renderedPath);
        fs.mkdirSync(path.dirname(fullPath), { recursive: true });
        fs.writeFileSync(fullPath, content, "utf-8");
      }
    }

    // Render next_steps variables too
    const renderedNextSteps = (pattern.data.next_steps ?? []).map((step) =>
      Handlebars.compile(step, { noEscape: true })(resolved)
    );

    return {
      files: generatedFiles,
      pattern: pattern.data.name,
      language: pattern.data.language,
      outputDir,
      dryRun: this.dryRun,
      generatedAt: new Date().toISOString(),
      nextSteps: renderedNextSteps,
    };
  }
}
