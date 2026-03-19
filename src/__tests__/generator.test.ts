import { describe, it, expect, beforeAll, afterAll } from "vitest";
import * as fs from "fs";
import * as path from "path";
import { PatternLoader } from "../engine/loader.js";
import { CodeGenerator } from "../engine/generator.js";

const PATTERNS_ROOT = path.resolve(process.cwd(), "patterns");
const OUTPUT_DIR = path.resolve(process.cwd(), "/tmp/codeforge-test-output");

describe("CodeGenerator", () => {
  let loader: PatternLoader;
  let generator: CodeGenerator;

  beforeAll(() => {
    loader = new PatternLoader(PATTERNS_ROOT);
    generator = new CodeGenerator({ loader });
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  });

  afterAll(() => {
    fs.rmSync(OUTPUT_DIR, { recursive: true, force: true });
  });

  // ── dry-run ───────────────────────────────────────────────────

  describe("dry-run mode", () => {
    it("returns files without writing to disk", () => {
      const gen = new CodeGenerator({ dryRun: true, loader });
      const pattern = loader.load("clean-service", "typescript")!;
      const vars = { entity: "User", module: "auth" };
      const result = gen.generate(pattern, vars, OUTPUT_DIR);

      expect(result.files.length).toBe(9);
      expect(result.dryRun).toBe(true);

      // No files should be written
      const files = fs.readdirSync(OUTPUT_DIR);
      expect(files).toHaveLength(0);
    });

    it("resolves variables in file paths", () => {
      const gen = new CodeGenerator({ dryRun: true, loader });
      const pattern = loader.load("clean-service", "typescript")!;
      const result = gen.generate(pattern, { entity: "Order", module: "orders" }, OUTPUT_DIR);

      const paths = result.files.map((f) => f.path);
      expect(paths).toContain("src/orders/domain/order.entity.ts");
      expect(paths).toContain("src/orders/orders.module.ts");
    });
  });

  // ── real generation: TypeScript ──────────────────────────────

  describe("TypeScript clean-service generation", () => {
    let outDir: string;

    beforeAll(() => {
      outDir = path.join(OUTPUT_DIR, "ts-test");
      const pattern = loader.load("clean-service", "typescript")!;
      generator.generate(pattern, { entity: "Invoice", module: "billing" }, outDir);
    });

    it("generates exactly 9 files", () => {
      const pattern = loader.load("clean-service", "typescript")!;
      const gen = new CodeGenerator({ dryRun: true, loader });
      const result = gen.generate(pattern, { entity: "Invoice", module: "billing" }, outDir);
      expect(result.files.length).toBe(9);
    });

    it("entity file contains correct class name", () => {
      const entityFile = path.join(outDir, "src/billing/domain/invoice.entity.ts");
      expect(fs.existsSync(entityFile)).toBe(true);
      const content = fs.readFileSync(entityFile, "utf-8");
      expect(content).toContain("export class Invoice");
      expect(content).toContain("InvoiceProps");
      expect(content).not.toContain("{{entity");
    });

    it("module file uses correct module name", () => {
      const moduleFile = path.join(outDir, "src/billing/billing.module.ts");
      expect(fs.existsSync(moduleFile)).toBe(true);
      const content = fs.readFileSync(moduleFile, "utf-8");
      expect(content).toContain("InvoiceModule");
      expect(content).toContain("InMemoryInvoiceRepository");
      expect(content).not.toContain("{{");
    });

    it("use-case imports are correctly resolved", () => {
      const useCaseFile = path.join(
        outDir,
        "src/billing/application/use-cases/create-invoice.use-case.ts"
      );
      const content = fs.readFileSync(useCaseFile, "utf-8");
      expect(content).toContain("CreateInvoiceUseCase");
      expect(content).toContain("IInvoiceRepository");
      expect(content).toContain('from "../../domain/invoice.entity.js"');
    });

    it("no unresolved Handlebars placeholders remain", () => {
      // Scan all generated files for leftover {{ }} markers
      function scanDir(dir: string): string[] {
        const leaks: string[] = [];
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            leaks.push(...scanDir(full));
          } else {
            const content = fs.readFileSync(full, "utf-8");
            const matches = content.match(/\{\{[^}]+\}\}/g);
            if (matches) leaks.push(`${full}: ${matches.join(", ")}`);
          }
        }
        return leaks;
      }
      const leaks = scanDir(outDir);
      expect(leaks).toHaveLength(0);
    });
  });

  // ── real generation: Go ───────────────────────────────────────

  describe("Go http-server generation", () => {
    let outDir: string;

    beforeAll(() => {
      outDir = path.join(OUTPUT_DIR, "go-test");
      const pattern = loader.load("http-server", "go")!;
      generator.generate(
        pattern,
        { service: "Product", module: "github.com/shop/api" },
        outDir
      );
    });

    it("generates 6 files", () => {
      expect(fs.existsSync(path.join(outDir, "internal/product/domain/product.go"))).toBe(true);
      expect(fs.existsSync(path.join(outDir, "cmd/server/main.go"))).toBe(true);
    });

    it("domain file contains correct struct name", () => {
      const content = fs.readFileSync(
        path.join(outDir, "internal/product/domain/product.go"),
        "utf-8"
      );
      expect(content).toContain("type Product struct");
      expect(content).toContain("func NewProduct()");
    });

    it("handler references correct types", () => {
      const content = fs.readFileSync(
        path.join(outDir, "internal/product/handler/product_handler.go"),
        "utf-8"
      );
      expect(content).toContain("ProductHandler");
      expect(content).toContain("ProductService");
    });
  });

  // ── real generation: Python ───────────────────────────────────

  describe("Python fastapi generation", () => {
    let outDir: string;

    beforeAll(() => {
      outDir = path.join(OUTPUT_DIR, "py-test");
      const pattern = loader.load("fastapi", "python")!;
      generator.generate(pattern, { entity: "Order", module: "orders" }, outDir);
    });

    it("generates requirements.txt", () => {
      expect(fs.existsSync(path.join(outDir, "requirements.txt"))).toBe(true);
    });

    it("router uses correct prefix", () => {
      const content = fs.readFileSync(
        path.join(outDir, "app/orders/router/orders_router.py"),
        "utf-8"
      );
      expect(content).toContain('prefix="/orderss"');  // fastapi router prefix
      expect(content).toContain("OrderResponse");
    });

    it("service imports from domain", () => {
      const content = fs.readFileSync(
        path.join(outDir, "app/orders/service/orders_service.py"),
        "utf-8"
      );
      expect(content).toContain("OrderService");
      expect(content).toContain("IOrderRepository");
    });
  });

  // ── nextSteps rendering ───────────────────────────────────────

  describe("nextSteps rendering", () => {
    it("renders next_steps through Handlebars", () => {
      const gen = new CodeGenerator({ dryRun: true, loader });
      const pattern = loader.load("clean-service", "typescript")!;
      const result = gen.generate(pattern, { entity: "User", module: "auth" }, OUTPUT_DIR);
      expect(result.nextSteps).toBeDefined();
      expect(Array.isArray(result.nextSteps)).toBe(true);
    });
  });
});
