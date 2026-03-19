#!/usr/bin/env node
/**
 * CodeForge CLI
 * Pattern-based AI code generation tool
 *
 * Usage:
 *   codeforge generate <pattern> --lang <lang> [-v key=val]
 *   codeforge list [--lang <lang>]
 *   codeforge ask "<prompt>"
 *   codeforge info <pattern> --lang <lang>
 *   codeforge validate <pattern.yaml>
 */

import { Command } from "commander";
import chalk from "chalk";
import * as fs from "fs";
import { PatternLoader } from "./engine/loader.js";
import { CodeGenerator } from "./engine/generator.js";
import { PatternValidator } from "./validator/schema.js";
import { AIAgent } from "./agent/ai-agent.js";
import { SupportedLanguage } from "./types/index.js";

const program = new Command();

// ── Helpers ───────────────────────────────────────────────────

function parseVars(varArgs: string[]): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const v of varArgs) {
    const idx = v.indexOf("=");
    if (idx === -1) {
      console.error(chalk.red(`✗ Invalid variable format: ${v}  (use key=value)`));
      process.exit(1);
    }
    vars[v.slice(0, idx).trim()] = v.slice(idx + 1).trim();
  }
  return vars;
}

function banner() {
  console.log(chalk.cyan("┌─────────────────────────────────────┐"));
  console.log(chalk.cyan("│") + chalk.bold("  CodeForge") + chalk.dim(" – AI Code Generator  ") + chalk.cyan("│"));
  console.log(chalk.cyan("└─────────────────────────────────────┘"));
}

// ── Program config ────────────────────────────────────────────

program
  .name("codeforge")
  .description("Pattern-based AI code generation tool")
  .version("0.1.0");

// ──────────────────────────────────────────────────────────────
// COMMAND: generate
// ──────────────────────────────────────────────────────────────

program
  .command("generate <pattern>")
  .description("Generate code from a pattern")
  .requiredOption("-l, --lang <lang>", "Target language: typescript | go | python")
  .option("-o, --output <dir>", "Output directory", "./output")
  .option("-v, --var <key=val>", "Template variable (repeatable)", collect, [])
  .option("--dry-run", "Preview without writing files", false)
  .option("--ai", "Let AI enhance variable context", false)
  .option("--review", "AI reviews generated code after generation", false)
  .action(async (patternName: string, opts: Record<string, unknown>) => {
    banner();
    const loader = new PatternLoader();
    const lang = opts.lang as SupportedLanguage;
    const output = opts.output as string;
    const varArgs = opts.var as string[];
    const dryRun = opts.dryRun as boolean;
    const useAI = opts.ai as boolean;
    const doReview = opts.review as boolean;

    // Load pattern
    const pattern = loader.load(patternName, lang);
    if (!pattern) {
      console.error(chalk.red(`\n✗ Pattern "${patternName}" not found for ${lang}`));
      console.log(chalk.dim("  Run: codeforge list  to see available patterns\n"));
      process.exit(1);
    }

    console.log(
      `\n${chalk.bold("Pattern:")} ${chalk.yellow(patternName)}  ` +
      `${chalk.bold("Lang:")} ${chalk.green(lang)}  ` +
      `${chalk.bold("Arch:")} ${chalk.cyan(pattern.data.architecture)}\n`
    );

    // Parse provided variables
    let variables = parseVars(varArgs);

    // Check missing
    const missing = pattern.getMissingVars(variables);
    if (missing.length > 0) {
      console.error(chalk.red("✗ Missing required variables:"));
      missing.forEach((m) => console.error(chalk.yellow(`  --var ${m}=<value>`)));
      console.log(chalk.dim(`\n  Run: codeforge info ${patternName} --lang ${lang}  for details\n`));
      process.exit(1);
    }

    // AI enhancement
    if (useAI) {
      console.log(chalk.magenta("🤖 AI enhancing variables..."));
      const agent = new AIAgent();
      const enhanced = await agent.enhanceVariables(pattern, variables);
      variables = enhanced.variables;

      if (enhanced.suggestions.length) {
        console.log(chalk.dim("\n💡 AI suggestions:"));
        enhanced.suggestions.forEach((s) => console.log(chalk.dim(`   • ${s}`)));
      }
      console.log();
    }

    // Generate
    const generator = new CodeGenerator({ dryRun });
    const result = generator.generate(pattern, variables, output);

    if (dryRun) {
      console.log(chalk.yellow("DRY RUN — files that would be created:\n"));
      result.files.forEach((f) =>
        console.log(`  ${chalk.cyan("📄")} ${f.path}  ${chalk.dim(`(${f.size} chars)`)}`)
      );
    } else {
      console.log(chalk.green(`✓ Generated ${result.files.length} files → ${output}\n`));
      result.files.forEach((f) =>
        console.log(`  ${chalk.green("✓")} ${chalk.cyan(f.path)}`)
      );
    }

    // AI review
    if (doReview && !dryRun) {
      console.log(chalk.magenta("\n🔍 AI reviewing generated code..."));
      const agent = new AIAgent();
      const suggestions = await agent.reviewGenerated(result.files, pattern);
      if (suggestions.length) {
        console.log(chalk.bold("\n💡 AI Review:"));
        suggestions.forEach((s) => console.log(`  ${chalk.dim("•")} ${s}`));
      }
    }

    // Next steps
    if (!dryRun && result.nextSteps.length) {
      console.log(chalk.bold("\nNext steps:"));
      result.nextSteps.forEach((s) =>
        console.log(`  ${chalk.dim("→")} ${s}`)
      );
    }

    console.log();
  });

// ──────────────────────────────────────────────────────────────
// COMMAND: list
// ──────────────────────────────────────────────────────────────

program
  .command("list")
  .description("List all available patterns")
  .option("-l, --lang <lang>", "Filter by language")
  .action((opts) => {
    const loader = new PatternLoader();
    let patterns = loader.listAll();

    if (opts.lang) {
      patterns = patterns.filter((p) => p.lang === opts.lang);
    }

    if (patterns.length === 0) {
      console.log(chalk.yellow("No patterns found."));
      console.log(chalk.dim("Add patterns to the ./patterns directory.\n"));
      return;
    }

    console.log(chalk.cyan.bold("\nAvailable Patterns\n"));
    console.log(
      chalk.bold(
        "  " +
        "Pattern".padEnd(24) +
        "Language".padEnd(14) +
        "Architecture".padEnd(22) +
        "Variables"
      )
    );
    console.log(chalk.dim("  " + "─".repeat(80)));

    for (const p of patterns) {
      console.log(
        "  " +
        chalk.yellow(p.name.padEnd(24)) +
        chalk.green(p.lang.padEnd(14)) +
        chalk.cyan(p.architecture.padEnd(22)) +
        chalk.dim(p.required_vars.join(", "))
      );
    }
    console.log();
  });

// ──────────────────────────────────────────────────────────────
// COMMAND: ask  (pure AI-driven generation)
// ──────────────────────────────────────────────────────────────

program
  .command("ask <prompt>")
  .description("Describe what you want; AI picks pattern + variables")
  .option("-l, --lang <lang>", "Preferred language hint")
  .option("-o, --output <dir>", "Output directory", "./output")
  .option("--dry-run", "Preview without writing files", false)
  .action(async (prompt: string, opts: Record<string, unknown>) => {
    banner();
    console.log(chalk.magenta.bold("\n🤖 AI Agent Mode\n"));
    console.log(chalk.dim(`  Prompt: "${prompt}"\n`));
    const output = opts.output as string;
    const dryRun = opts.dryRun as boolean;

    const agent = new AIAgent();
    const loader = new PatternLoader();

    // Agent plans
    process.stdout.write(chalk.magenta("  Analyzing prompt..."));
    const plan = await agent.planFromPrompt(prompt, opts.lang as SupportedLanguage);
    console.log(chalk.green(" done\n"));

    console.log(`  ${chalk.bold("Pattern:")}    ${chalk.yellow(plan.pattern)}`);
    console.log(`  ${chalk.bold("Language:")}   ${chalk.green(plan.lang)}`);
    console.log(`  ${chalk.bold("Variables:")}  ${JSON.stringify(plan.variables)}`);
    console.log(`  ${chalk.bold("Reasoning:")}  ${chalk.dim(plan.reasoning)}`);
    console.log(`  ${chalk.bold("Confidence:")} ${confidenceBar(plan.confidence)}\n`);

    if (plan.confidence < 0.6) {
      console.log(chalk.yellow("⚠ Low confidence — verify the plan before proceeding."));
    }

    // Load and generate
    const pattern = loader.load(plan.pattern, plan.lang);
    if (!pattern) {
      console.error(chalk.red(`✗ Pattern "${plan.pattern}" not found.`));
      console.log(chalk.dim("  Run: codeforge list\n"));
      process.exit(1);
    }

    const generator = new CodeGenerator({ dryRun });
    const result = generator.generate(pattern, plan.variables, output);

    if (dryRun) {
      console.log(chalk.yellow("DRY RUN — files that would be created:\n"));
      result.files.forEach((f) =>
        console.log(`  ${chalk.cyan("📄")} ${f.path}`)
      );
    } else {
      console.log(chalk.green(`✓ Generated ${result.files.length} files → ${output}\n`));
      result.files.forEach((f) =>
        console.log(`  ${chalk.green("✓")} ${chalk.cyan(f.path)}`)
      );
    }

    if (!dryRun && result.nextSteps.length) {
      console.log(chalk.bold("\nNext steps:"));
      result.nextSteps.forEach((s) =>
        console.log(`  ${chalk.dim("→")} ${s}`)
      );
    }
    console.log();
  });

// ──────────────────────────────────────────────────────────────
// COMMAND: info
// ──────────────────────────────────────────────────────────────

program
  .command("info <pattern>")
  .description("Show detailed info about a pattern")
  .requiredOption("-l, --lang <lang>", "Language")
  .action((patternName: string, opts) => {
    const loader = new PatternLoader();
    const pattern = loader.load(patternName, opts.lang as SupportedLanguage);

    if (!pattern) {
      console.error(chalk.red(`✗ Pattern "${patternName}" not found for ${opts.lang}\n`));
      process.exit(1);
    }

    const d = pattern.data;
    console.log(chalk.cyan.bold(`\n  ${d.name}`) + chalk.dim(`  v${d.version}`));
    console.log(`  ${chalk.bold("Language:")}     ${chalk.green(d.language)}`);
    console.log(`  ${chalk.bold("Architecture:")} ${chalk.cyan(d.architecture)}`);
    console.log(`  ${chalk.bold("Description:")}  ${d.description}`);
    if (d.author) console.log(`  ${chalk.bold("Author:")}       ${chalk.dim(d.author)}`);

    console.log(chalk.bold("\n  Variables:"));
    for (const v of d.variables) {
      const req = v.required === false ? chalk.dim("[optional]") : chalk.red("[required]");
      console.log(
        `    ${chalk.yellow(v.name.padEnd(20))} ${req.padEnd(12)} ` +
        chalk.dim(`e.g. "${v.example}"  — ${v.description}`)
      );
    }

    console.log(chalk.bold("\n  Files to generate:"));
    d.files.forEach((f) =>
      console.log(`    ${chalk.cyan("📄")} ${f.path}  ${chalk.dim(f.description ?? "")}`)
    );

    console.log(chalk.bold("\n  Usage:"));
    const vars = d.variables
      .filter((v) => v.required !== false)
      .map((v) => `-v ${v.name}=${v.example}`)
      .join(" ");
    console.log(
      `    ${chalk.dim("$")} codeforge generate ${d.name} --lang ${d.language} ${vars}\n`
    );
  });

// ──────────────────────────────────────────────────────────────
// COMMAND: validate
// ──────────────────────────────────────────────────────────────

program
  .command("validate <file>")
  .description("Validate a pattern YAML file")
  .action((filePath: string) => {
    const validator = new PatternValidator();
    const result = validator.validateFile(filePath);

    if (result.valid) {
      console.log(chalk.green(`\n✓ Pattern is valid`));
      console.log(chalk.dim(`  Files: ${result.fileCount}  Variables: ${result.varCount}`));
      if (result.warnings.length) {
        console.log(chalk.yellow("\nWarnings:"));
        result.warnings.forEach((w) => console.log(chalk.yellow(`  ⚠ ${w}`)));
      }
    } else {
      console.log(chalk.red(`\n✗ Validation failed:`));
      result.errors.forEach((e) => console.log(chalk.red(`  • ${e}`)));
      process.exit(1);
    }
    console.log();
  });

// ──────────────────────────────────────────────────────────────
// COMMAND: new-pattern  (interactive wizard)
// ──────────────────────────────────────────────────────────────

program
  .command("new-pattern")
  .description("Interactively create a new pattern with guided wizard")
  .option("-d, --patterns-dir <dir>", "Patterns root directory", "./patterns")
  .action(async (opts: Record<string, unknown>) => {
    const { runNewPatternWizard } = await import("./wizard/new-pattern.js");
    await runNewPatternWizard(opts.patternsDir as string);
  });

// ──────────────────────────────────────────────────────────────
// COMMAND: refactor  (AI analyzes existing code)
// ──────────────────────────────────────────────────────────────

program
  .command("refactor <source-dir>")
  .description("Analyze existing code and suggest the best pattern to apply")
  .option("-o, --output <file>", "Save markdown report to file")
  .option("--apply", "Auto-generate the suggested pattern into ./output", false)
  .action(async (sourceDir: string, opts: Record<string, unknown>) => {
    banner();
    console.log(chalk.magenta.bold("\n🔍 Refactor Analysis Mode\n"));
    console.log(chalk.dim(`  Scanning: ${sourceDir}\n`));

    const { RefactorAnalyzer } = await import("./agent/refactor-analyzer.js");
    const loader = new PatternLoader();

    const analyzer = new RefactorAnalyzer();
    const patterns = loader.listAll();

    process.stdout.write(chalk.magenta("  Analyzing source code..."));
    let suggestion;
    try {
      suggestion = await analyzer.analyze(sourceDir, patterns);
    } catch (err) {
      console.log(chalk.red(" failed"));
      console.error(chalk.red(`\n✗ ${(err as Error).message}\n`));
      process.exit(1);
    }
    console.log(chalk.green(" done\n"));

    analyzer.printSuggestion(suggestion);

    // Save report
    const reportPath = opts.output as string | undefined;
    if (reportPath) {
      const report = analyzer.buildMigrationReport(suggestion, sourceDir);
      fs.writeFileSync(reportPath, report, "utf-8");
      console.log(chalk.green(`\n  ✓ Report saved → ${reportPath}`));
    }

    // Auto-apply
    if (opts.apply) {
      console.log(chalk.magenta("\n  Applying suggested pattern..."));
      const pattern = loader.load(suggestion.pattern, suggestion.language as SupportedLanguage);
      if (!pattern) {
        console.error(chalk.red(`\n✗ Pattern "${suggestion.pattern}" not found for ${suggestion.language}`));
        process.exit(1);
      }
      const missing = pattern.getMissingVars(suggestion.suggestedVars);
      if (missing.length > 0) {
        console.log(chalk.yellow(`\n  ⚠ Missing variables for auto-apply: ${missing.join(", ")}`));
        console.log(chalk.dim(`  Run manually: codeforge generate ${suggestion.pattern} --lang ${suggestion.language} ${
          Object.entries(suggestion.suggestedVars).map(([k, v]) => `-v ${k}=${v}`).join(" ")
        }`));
      } else {
        const generator = new CodeGenerator();
        const result = generator.generate(pattern, suggestion.suggestedVars, "./output");
        console.log(chalk.green(`\n  ✓ Generated ${result.files.length} files → ./output`));
        result.files.forEach((f) => console.log(`    ${chalk.green("✓")} ${chalk.cyan(f.path)}`));
      }
    } else {
      // Just print the generate command
      console.log(chalk.bold("\n  To apply:"));
      console.log(
        `  ${chalk.dim("$")} codeforge generate ${suggestion.pattern} --lang ${suggestion.language} ` +
        Object.entries(suggestion.suggestedVars).map(([k, v]) => `-v ${k}=${v}`).join(" ")
      );
    }
    console.log();
  });



function collect(val: string, arr: string[]): string[] {
  arr.push(val);
  return arr;
}

function confidenceBar(c: number): string {
  const filled = Math.round(c * 10);
  const bar = "█".repeat(filled) + "░".repeat(10 - filled);
  const color = c >= 0.8 ? chalk.green : c >= 0.6 ? chalk.yellow : chalk.red;
  return color(`${bar} ${Math.round(c * 100)}%`);
}

// ── Run ───────────────────────────────────────────────────────

program.parse(process.argv);
