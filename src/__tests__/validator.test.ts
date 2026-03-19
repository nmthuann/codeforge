import { describe, it, expect, beforeAll } from "vitest";
import * as path from "path";
import * as fs from "fs";
import * as os from "os";
import { PatternValidator } from "../validator/schema.js";

describe("PatternValidator", () => {
  let validator: PatternValidator;
  const PATTERNS_ROOT = path.resolve(process.cwd(), "patterns");

  beforeAll(() => {
    validator = new PatternValidator();
  });

  // ── built-in patterns ─────────────────────────────────────────

  describe("built-in patterns are valid", () => {
    const cases = [
      ["typescript", "clean-service"],
      ["typescript", "prisma-service"],
      ["go", "http-server"],
      ["go", "gorm-service"],
      ["python", "fastapi"],
    ];

    for (const [lang, name] of cases) {
      it(`${lang}/${name}`, () => {
        const filePath = path.join(PATTERNS_ROOT, lang, name, "pattern.yaml");
        const result = validator.validateFile(filePath);
        if (!result.valid) {
          console.error(result.errors);
        }
        expect(result.valid).toBe(true);
        expect(result.fileCount).toBeGreaterThan(0);
        expect(result.varCount).toBeGreaterThan(0);
      });
    }
  });

  // ── validateFile: error cases ─────────────────────────────────

  describe("validateFile()", () => {
    it("returns invalid for missing file", () => {
      const result = validator.validateFile("/tmp/does-not-exist.yaml");
      expect(result.valid).toBe(false);
      expect(result.errors[0]).toContain("not found");
    });

    it("returns invalid for malformed YAML", () => {
      const tmpFile = path.join(os.tmpdir(), "bad.yaml");
      fs.writeFileSync(tmpFile, "name: [unclosed", "utf-8");
      const result = validator.validateFile(tmpFile);
      expect(result.valid).toBe(false);
      fs.unlinkSync(tmpFile);
    });
  });

  // ── validateData: schema rules ────────────────────────────────

  describe("validateData()", () => {
    const base = {
      name: "test-pattern",
      language: "typescript",
      architecture: "clean",
      description: "Test",
      version: "1.0.0",
      variables: [{ name: "entity", description: "Entity name", example: "User" }],
      files: [{ path: "src/{{entity}}.ts", template: "entity.ts.hbs" }],
      rules: { naming: { entity: "PascalCase" } },
    };

    it("accepts valid minimal pattern", () => {
      const result = validator.validateData(base);
      expect(result.valid).toBe(true);
    });

    it("rejects unknown language", () => {
      const result = validator.validateData({ ...base, language: "ruby" });
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.includes("language"))).toBe(true);
    });

    it("rejects empty variables array", () => {
      const result = validator.validateData({ ...base, variables: [] });
      expect(result.valid).toBe(false);
    });

    it("rejects empty files array", () => {
      const result = validator.validateData({ ...base, files: [] });
      expect(result.valid).toBe(false);
    });

    it("rejects invalid transform value", () => {
      const result = validator.validateData({
        ...base,
        variables: [
          { ...base.variables[0], transform: "WeirdCase" },
        ],
      });
      expect(result.valid).toBe(false);
    });

    it("warns about missing author", () => {
      const result = validator.validateData(base);
      expect(result.warnings.some((w) => w.includes("author"))).toBe(true);
    });

    it("warns about missing next_steps", () => {
      const result = validator.validateData(base);
      expect(result.warnings.some((w) => w.includes("next_steps"))).toBe(true);
    });

    it("no warnings when all optional fields present", () => {
      const full = {
        ...base,
        author: "me",
        next_steps: ["npm install"],
      };
      const result = validator.validateData(full);
      expect(result.warnings).toHaveLength(0);
    });
  });
});
