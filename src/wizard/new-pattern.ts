import * as fs from "fs";
import * as path from "path";
import * as readline from "readline";
import chalk from "chalk";

// ── Minimal inline prompts (no heavy deps) ────────────────────

function ask(rl: readline.Interface, question: string): Promise<string> {
  return new Promise((resolve) => {
    rl.question(question, (answer) => resolve(answer.trim()));
  });
}

async function askRequired(rl: readline.Interface, question: string): Promise<string> {
  let val = "";
  while (!val) {
    val = await ask(rl, question);
    if (!val) console.log(chalk.red("  This field is required."));
  }
  return val;
}

async function askChoice(
  rl: readline.Interface,
  question: string,
  choices: string[],
  defaultIdx = 0
): Promise<string> {
  choices.forEach((c, i) =>
    console.log(`  ${chalk.dim(`${i + 1}.`)} ${i === defaultIdx ? chalk.cyan(c) : c}`)
  );
  while (true) {
    const raw = await ask(rl, `${question} [1-${choices.length}] (default ${defaultIdx + 1}): `);
    if (!raw) return choices[defaultIdx];
    const n = parseInt(raw);
    if (n >= 1 && n <= choices.length) return choices[n - 1];
    console.log(chalk.red(`  Enter a number between 1 and ${choices.length}`));
  }
}

async function askYN(rl: readline.Interface, question: string, def = true): Promise<boolean> {
  const hint = def ? "Y/n" : "y/N";
  const raw = await ask(rl, `${question} [${hint}]: `);
  if (!raw) return def;
  return raw.toLowerCase().startsWith("y");
}

// ── Variable collector ────────────────────────────────────────

async function collectVariables(rl: readline.Interface): Promise<
  Array<{
    name: string;
    description: string;
    example: string;
    transform: string;
    required: boolean;
  }>
> {
  const vars: ReturnType<typeof collectVariables> extends Promise<infer T> ? T : never = [];
  console.log(chalk.bold("\n  Variables") + chalk.dim("  (press Enter with empty name to finish)"));

  const transforms = [
    "PascalCase",
    "camelCase",
    "kebab-case",
    "snake_case",
    "UPPER_CASE",
    "(none)",
  ];

  while (true) {
    console.log(chalk.dim(`\n  — Variable #${vars.length + 1}`));
    const name = await ask(rl, "    Name (or Enter to finish): ");
    if (!name) break;

    const description = await askRequired(rl, "    Description: ");
    const example = await askRequired(rl, "    Example value: ");

    console.log("    Transform:");
    const transform = await askChoice(rl, "    Pick transform", transforms, 0);
    const required = await askYN(rl, "    Required?", true);

    vars.push({
      name,
      description,
      example,
      transform: transform === "(none)" ? "" : transform,
      required,
    });
  }

  return vars;
}

// ── File entry collector ──────────────────────────────────────

async function collectFiles(rl: readline.Interface): Promise<
  Array<{ path: string; template: string; description: string }>
> {
  const files: ReturnType<typeof collectFiles> extends Promise<infer T> ? T : never = [];
  console.log(
    chalk.bold("\n  Files to generate") +
    chalk.dim("  (use {{varName_kebab}} etc. in paths; empty template name to finish)")
  );

  while (true) {
    console.log(chalk.dim(`\n  — File #${files.length + 1}`));
    const filePath = await ask(rl, "    Output path (e.g. src/{{entity_kebab}}/model.ts): ");
    if (!filePath) break;

    const template = await askRequired(rl, "    Template filename (e.g. model.ts.hbs): ");
    const description = await ask(rl, "    Description (optional): ");

    files.push({ path: filePath, template, description });
  }

  return files;
}

// ── YAML builder ──────────────────────────────────────────────

function buildYAML(data: {
  name: string;
  language: string;
  architecture: string;
  description: string;
  author: string;
  variables: Array<{ name: string; description: string; example: string; transform: string; required: boolean }>;
  files: Array<{ path: string; template: string; description: string }>;
}): string {
  const lines: string[] = [
    `name: ${data.name}`,
    `language: ${data.language}`,
    `architecture: ${data.architecture}`,
    `version: "1.0.0"`,
    `author: ${data.author || "unknown"}`,
    `description: >`,
    `  ${data.description}`,
    ``,
    `variables:`,
  ];

  for (const v of data.variables) {
    lines.push(`  - name: ${v.name}`);
    lines.push(`    description: ${v.description}`);
    lines.push(`    example: ${v.example}`);
    if (v.transform) lines.push(`    transform: ${v.transform}`);
    lines.push(`    required: ${v.required}`);
  }

  lines.push(``, `files:`);
  for (const f of data.files) {
    lines.push(`  - path: ${f.path}`);
    lines.push(`    template: ${f.template}`);
    if (f.description) lines.push(`    description: ${f.description}`);
  }

  lines.push(
    ``,
    `rules:`,
    `  naming:`,
    `    entity: PascalCase`,
    `    file: kebab-case`,
    `    variable: camelCase`,
    `    module: kebab-case`,
    ``,
    `next_steps:`,
    `  - "TODO: Add setup steps"`,
  );

  return lines.join("\n") + "\n";
}

// ── Stub template generator ───────────────────────────────────

function buildStubTemplate(filePath: string, vars: string[]): string {
  const ext = filePath.split(".").pop() ?? "txt";
  const varBlock = vars.map((v) => `{{${v}}}`).join(", ");

  const stubs: Record<string, string> = {
    ts: `// Generated file\n// Variables: ${varBlock}\n\nexport class {{entity_pascal}} {\n  // TODO: implement\n}\n`,
    go: `package main\n\n// Variables: ${varBlock}\n\n// TODO: implement\n`,
    py: `"""Generated file\nVariables: ${varBlock}\n"""\n\n# TODO: implement\n`,
    hbs: `{{! Generated template }}\n{{! Variables: ${varBlock} }}\n\n`,
  };

  return stubs[ext] ?? `// Variables: ${varBlock}\n// TODO: implement\n`;
}

// ── Main wizard ───────────────────────────────────────────────

export async function runNewPatternWizard(patternsRoot: string): Promise<void> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  console.log(chalk.cyan.bold("\n╔══════════════════════════════════╗"));
  console.log(chalk.cyan.bold("║   New Pattern Wizard             ║"));
  console.log(chalk.cyan.bold("╚══════════════════════════════════╝\n"));

  try {
    // ── Basic info ───────────────────────────────────────────
    console.log(chalk.bold("  Basic info"));

    const name = await askRequired(rl, "  Pattern name (e.g. rest-api): ");
    const normalizedName = name.toLowerCase().replace(/\s+/g, "-");

    const languages = ["typescript", "go", "python"];
    console.log("\n  Language:");
    const language = await askChoice(rl, "  Pick language", languages, 0);

    const architecture = await ask(
      rl,
      "  Architecture (e.g. clean-architecture, mvc, rest-api): "
    ) || "custom";

    const description = await askRequired(rl, "  Description: ");
    const author = await ask(rl, "  Author (optional): ");

    // ── Variables ────────────────────────────────────────────
    const variables = await collectVariables(rl);

    if (variables.length === 0) {
      console.log(chalk.yellow("\n  ⚠ No variables defined. Adding a default 'name' variable."));
      variables.push({
        name: "name",
        description: "Main name for the generated artifact",
        example: "MyService",
        transform: "PascalCase",
        required: true,
      });
    }

    // ── Files ────────────────────────────────────────────────
    const files = await collectFiles(rl);

    if (files.length === 0) {
      console.log(chalk.yellow("\n  ⚠ No files defined. You can add them manually in pattern.yaml."));
    }

    // ── Preview + confirm ────────────────────────────────────
    const patternDir = path.join(patternsRoot, language, normalizedName);
    const templateDir = path.join(patternDir, "templates");

    console.log(chalk.bold("\n  Summary"));
    console.log(`  ${chalk.bold("Pattern:")}      ${chalk.yellow(normalizedName)}`);
    console.log(`  ${chalk.bold("Language:")}     ${chalk.green(language)}`);
    console.log(`  ${chalk.bold("Architecture:")} ${chalk.cyan(architecture)}`);
    console.log(`  ${chalk.bold("Variables:")}    ${variables.map((v) => v.name).join(", ")}`);
    console.log(`  ${chalk.bold("Files:")}        ${files.length} template(s)`);
    console.log(`  ${chalk.bold("Output dir:")}   ${patternDir}`);

    const confirm = await askYN(rl, "\n  Create pattern?", true);
    if (!confirm) {
      console.log(chalk.dim("\n  Cancelled.\n"));
      return;
    }

    // ── Write files ──────────────────────────────────────────
    fs.mkdirSync(templateDir, { recursive: true });

    // pattern.yaml
    const yaml = buildYAML({ name: normalizedName, language, architecture, description, author, variables, files });
    fs.writeFileSync(path.join(patternDir, "pattern.yaml"), yaml, "utf-8");
    console.log(chalk.green(`\n  ✓ ${path.join(patternDir, "pattern.yaml")}`));

    // stub templates
    const varNames = variables.map((v) => v.name);
    for (const f of files) {
      const tplPath = path.join(templateDir, f.template);
      if (!fs.existsSync(tplPath)) {
        const stub = buildStubTemplate(f.template, varNames);
        fs.writeFileSync(tplPath, stub, "utf-8");
        console.log(chalk.green(`  ✓ ${tplPath}`) + chalk.dim(" (stub)"));
      }
    }

    console.log(chalk.bold(`\n  Pattern "${normalizedName}" created!`));
    console.log(chalk.dim(`  Edit templates in: ${templateDir}`));
    console.log(chalk.dim(`  Test with: codeforge generate ${normalizedName} --lang ${language} --dry-run\n`));

  } finally {
    rl.close();
  }
}
