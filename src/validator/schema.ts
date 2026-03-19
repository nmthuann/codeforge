import * as fs from "fs";
import * as yaml from "js-yaml";
import { z } from "zod";
import { ValidationResult } from "../types/index.js";

// ── Zod schema ────────────────────────────────────────────────

const VariableSchema = z.object({
  name: z.string().min(1),
  description: z.string(),
  example: z.string(),
  transform: z
    .enum(["PascalCase", "camelCase", "kebab-case", "snake_case", "UPPER_CASE"])
    .optional(),
  required: z.boolean().optional(),
});

const FileSchema = z.object({
  path: z.string().min(1),
  template: z.string().min(1),
  description: z.string().optional(),
});

const NamingSchema = z.object({
  entity: z.enum(["PascalCase", "camelCase", "kebab-case", "snake_case"]).optional(),
  file: z.enum(["PascalCase", "camelCase", "kebab-case", "snake_case"]).optional(),
  variable: z.enum(["PascalCase", "camelCase", "kebab-case", "snake_case"]).optional(),
  module: z.enum(["PascalCase", "camelCase", "kebab-case", "snake_case"]).optional(),
});

const PatternSchema = z.object({
  name: z.string().min(1),
  language: z.enum(["typescript", "go", "python"]),
  architecture: z.string(),
  description: z.string(),
  version: z.string(),
  author: z.string().optional(),
  variables: z.array(VariableSchema).min(1),
  structure: z.array(z.string()).optional(),
  files: z.array(FileSchema).min(1),
  rules: z.object({
    naming: NamingSchema,
    dependencies: z.array(z.string()).optional(),
    devDependencies: z.array(z.string()).optional(),
    postGenerate: z.array(z.string()).optional(),
  }),
  next_steps: z.array(z.string()).optional(),
});

// ── Validator ─────────────────────────────────────────────────

export class PatternValidator {
  validateFile(filePath: string): ValidationResult {
    if (!fs.existsSync(filePath)) {
      return {
        valid: false,
        errors: [`File not found: ${filePath}`],
        warnings: [],
        fileCount: 0,
        varCount: 0,
      };
    }

    let data: unknown;
    try {
      data = yaml.load(fs.readFileSync(filePath, "utf-8"));
    } catch (e) {
      return {
        valid: false,
        errors: [`YAML parse error: ${(e as Error).message}`],
        warnings: [],
        fileCount: 0,
        varCount: 0,
      };
    }

    return this.validateData(data);
  }

  validateData(data: unknown): ValidationResult {
    const result = PatternSchema.safeParse(data);
    const warnings: string[] = [];

    if (!result.success) {
      return {
        valid: false,
        errors: result.error.issues.map(
          (e) => `${e.path.map(String).join(".")}: ${e.message}`
        ),
        warnings,
        fileCount: 0,
        varCount: 0,
      };
    }

    const pattern = result.data;

    // Soft warnings (don't fail validation)
    if (!pattern.author) warnings.push("Missing 'author' field");
    if (!pattern.next_steps?.length) warnings.push("No 'next_steps' provided");

    return {
      valid: true,
      errors: [],
      warnings,
      fileCount: pattern.files.length,
      varCount: pattern.variables.length,
    };
  }
}
