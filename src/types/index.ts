// ============================================================
// CodeForge - Core Type System
// All shared types across engine, agent, validator, patterns
// ============================================================

// ── Pattern Definition (the "DSL" – what lives in YAML) ──────

export interface PatternVariable {
  name: string;
  description: string;
  example: string;
  transform?: "PascalCase" | "camelCase" | "kebab-case" | "snake_case" | "UPPER_CASE";
  required?: boolean;
}

export interface PatternFile {
  path: string;        // supports {{variables}} via Handlebars
  template: string;    // filename under pattern's templates/ dir
  description?: string;
}

export interface NamingRules {
  entity?: "PascalCase" | "camelCase" | "kebab-case" | "snake_case";
  file?: "PascalCase" | "camelCase" | "kebab-case" | "snake_case";
  variable?: "PascalCase" | "camelCase" | "kebab-case" | "snake_case";
  module?: "PascalCase" | "camelCase" | "kebab-case" | "snake_case";
}

export interface PatternRules {
  naming: NamingRules;
  dependencies?: string[];
  devDependencies?: string[];
  postGenerate?: string[];  // shell commands to run after generation
}

export interface PatternData {
  name: string;
  language: SupportedLanguage;
  architecture: string;
  description: string;
  version: string;
  author?: string;
  variables: PatternVariable[];
  structure: string[];      // directory tree (documentation only)
  files: PatternFile[];
  rules: PatternRules;
  next_steps?: string[];
}

// ── Supported targets ─────────────────────────────────────────

export type SupportedLanguage = "typescript" | "go" | "python";

export type SupportedArch =
  | "clean-architecture"
  | "mvc"
  | "rest-api"
  | "graphql"
  | "microservice"
  | "cli"
  | "fastapi"
  | "http-server";

// ── Loaded Pattern (runtime) ──────────────────────────────────

export interface LoadedPattern {
  data: PatternData;
  templateDir: string;   // absolute path to templates/
  patternDir: string;    // absolute path to pattern root
  getMissingVars(provided: Record<string, string>): string[];
}

// ── Generation results ────────────────────────────────────────

export interface GeneratedFile {
  path: string;          // final relative path (vars resolved)
  content: string;       // rendered content
  size: number;          // char count
}

export interface GenerationResult {
  files: GeneratedFile[];
  pattern: string;
  language: string;
  outputDir: string;
  dryRun: boolean;
  generatedAt: string;
  nextSteps: string[];
}

// ── Agent types ───────────────────────────────────────────────

export interface AgentPlan {
  pattern: string;
  lang: SupportedLanguage;
  variables: Record<string, string>;
  reasoning: string;
  confidence: number;     // 0–1
}

export interface AgentEnhancement {
  variables: Record<string, string>;
  suggestions: string[];
}

// ── Validation ────────────────────────────────────────────────

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  fileCount: number;
  varCount: number;
}

// ── CLI context ───────────────────────────────────────────────

export interface GenerateOptions {
  lang: SupportedLanguage;
  output: string;
  var: string[];
  dryRun: boolean;
  ai: boolean;
}

export interface AskOptions {
  lang?: SupportedLanguage;
  output: string;
}
