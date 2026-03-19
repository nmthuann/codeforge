import { describe, it, expect, beforeAll } from "vitest";
import * as path from "path";
import { PatternLoader } from "../engine/loader.js";

const PATTERNS_ROOT = path.resolve(process.cwd(), "patterns");

describe("PatternLoader", () => {
  let loader: PatternLoader;

  beforeAll(() => {
    loader = new PatternLoader(PATTERNS_ROOT);
  });

  // ── listAll ──────────────────────────────────────────────────

  describe("listAll()", () => {
    it("returns all patterns across all languages", () => {
      const patterns = loader.listAll();
      expect(patterns.length).toBeGreaterThanOrEqual(5);
    });

    it("includes typescript, go, python patterns", () => {
      const langs = new Set(loader.listAll().map((p) => p.lang));
      expect(langs.has("typescript")).toBe(true);
      expect(langs.has("go")).toBe(true);
      expect(langs.has("python")).toBe(true);
    });

    it("every pattern entry has required fields", () => {
      for (const p of loader.listAll()) {
        expect(p.name).toBeTruthy();
        expect(p.lang).toBeTruthy();
        expect(p.architecture).toBeTruthy();
        expect(Array.isArray(p.required_vars)).toBe(true);
      }
    });
  });

  // ── load ─────────────────────────────────────────────────────

  describe("load()", () => {
    it("loads clean-service for typescript", () => {
      const pattern = loader.load("clean-service", "typescript");
      expect(pattern).not.toBeNull();
      expect(pattern!.data.name).toBe("clean-service");
      expect(pattern!.data.language).toBe("typescript");
    });

    it("loads http-server for go", () => {
      const pattern = loader.load("http-server", "go");
      expect(pattern).not.toBeNull();
      expect(pattern!.data.language).toBe("go");
    });

    it("loads fastapi for python", () => {
      const pattern = loader.load("fastapi", "python");
      expect(pattern).not.toBeNull();
      expect(pattern!.data.language).toBe("python");
    });

    it("returns null for unknown pattern", () => {
      const pattern = loader.load("does-not-exist", "typescript");
      expect(pattern).toBeNull();
    });

    it("pattern has files and variables", () => {
      const pattern = loader.load("clean-service", "typescript");
      expect(pattern!.data.files.length).toBeGreaterThan(0);
      expect(pattern!.data.variables.length).toBeGreaterThan(0);
    });
  });

  // ── getMissingVars ────────────────────────────────────────────

  describe("getMissingVars()", () => {
    it("returns missing required vars", () => {
      const pattern = loader.load("clean-service", "typescript")!;
      const missing = pattern.getMissingVars({});
      expect(missing).toContain("entity");
      expect(missing).toContain("module");
    });

    it("returns empty when all required vars provided", () => {
      const pattern = loader.load("clean-service", "typescript")!;
      const missing = pattern.getMissingVars({ entity: "User", module: "auth" });
      expect(missing).toHaveLength(0);
    });

    it("ignores optional vars", () => {
      const pattern = loader.load("clean-service", "typescript")!;
      // 'description' is optional — should not appear in missing
      const missing = pattern.getMissingVars({ entity: "User", module: "auth" });
      expect(missing).not.toContain("description");
    });
  });

  // ── resolveVariables ──────────────────────────────────────────

  describe("resolveVariables()", () => {
    it("generates all case variants for each variable", () => {
      const pattern = loader.load("clean-service", "typescript")!;
      const resolved = loader.resolveVariables(pattern.data, {
        entity: "UserProfile",
        module: "user-management",
      });

      // entity variants — input: "UserProfile" (splits into User + Profile)
      expect(resolved.entity_pascal).toBe("UserProfile");
      expect(resolved.entity_camel).toBe("userProfile");
      expect(resolved.entity_kebab).toBe("user-profile");
      expect(resolved.entity_snake).toBe("user_profile");
      expect(resolved.entity_upper).toBe("USER_PROFILE");

      // module variants
      expect(resolved.module_kebab).toBeDefined();
      expect(resolved.module_snake).toBeDefined();
    });

    it("applies PascalCase transform to entity", () => {
      const pattern = loader.load("clean-service", "typescript")!;
      const resolved = loader.resolveVariables(pattern.data, {
        entity: "order-item",
        module: "orders",
      });
      // transform: PascalCase is declared on entity — "order-item" → "OrderItem"
      expect(resolved.entity).toBe("OrderItem");
    });

    it("applies kebab-case transform to module", () => {
      const pattern = loader.load("clean-service", "typescript")!;
      const resolved = loader.resolveVariables(pattern.data, {
        entity: "User",
        module: "UserManagement",
      });
      // transform: kebab-case — "UserManagement" → "user-management"
      expect(resolved.module).toBe("user-management");
    });
  });
});
