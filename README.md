# CodeForge

> Pattern-based AI code generation CLI — generate clean architecture source code from YAML-defined patterns across TypeScript, Go, and Python.

## Install

```bash
npm install
npm run build
npm link        # makes `codeforge` available globally
```

Or run directly without linking:
```bash
node dist/cli.js <command>
# or
npx tsx src/cli.ts <command>
```

---

## Commands

### `generate` — scaffold from a pattern
```bash
codeforge generate <pattern> --lang <lang> -v key=value [-v ...] [--output ./out] [--dry-run] [--ai] [--review]
```

| Flag | Description |
|------|-------------|
| `-l, --lang` | `typescript` \| `go` \| `python` |
| `-v, --var` | Template variable `key=value` (repeatable) |
| `-o, --output` | Output directory (default: `./output`) |
| `--dry-run` | Preview files without writing |
| `--ai` | Use OpenAI to enhance/validate variables |
| `--review` | AI reviews generated code after writing |

```bash
# TypeScript clean architecture service
codeforge generate clean-service --lang typescript \
  -v entity=User -v module=auth

# Go HTTP server
codeforge generate http-server --lang go \
  -v service=Order -v module=github.com/myorg/shop

# Python FastAPI
codeforge generate fastapi --lang python \
  -v entity=Product -v module=catalog

# With AI enhancement + dry run
codeforge generate clean-service --lang typescript \
  -v entity=Invoice -v module=billing --ai --dry-run
```

---

### `ask` — natural language → AI picks pattern + vars
```bash
codeforge ask "REST API for user management in TypeScript"
codeforge ask "Go HTTP service for product catalog" --lang go
codeforge ask "FastAPI service for orders" --output ./my-service
```
Requires `OPENAI_API_KEY` environment variable.

---

### `list` — browse available patterns
```bash
codeforge list               # all patterns
codeforge list --lang go     # filter by language
```

---

### `info` — see pattern details + usage
```bash
codeforge info clean-service --lang typescript
codeforge info http-server --lang go
codeforge info fastapi --lang python
```

---

### `validate` — validate a pattern YAML
```bash
codeforge validate patterns/typescript/clean-service/pattern.yaml
```

---

## AI Setup

```bash
export OPENAI_API_KEY=sk-...
```

The agent uses `gpt-4o-mini` by default (fast + cheap). Change in `src/agent/ai-agent.ts`.

---

## Built-in Patterns

| Pattern | Language | Architecture | Variables |
|---------|----------|-------------|-----------|
| `clean-service` | TypeScript | Clean Architecture | `entity`, `module` |
| `http-server` | Go | Clean Architecture | `service`, `module` |
| `fastapi` | Python | Clean Architecture | `entity`, `module` |

---

## Adding Your Own Patterns

1. Create a directory: `patterns/<lang>/<pattern-name>/`
2. Add `pattern.yaml` (see schema below)
3. Add templates in `patterns/<lang>/<pattern-name>/templates/`

### `pattern.yaml` schema

```yaml
name: my-pattern
language: typescript        # typescript | go | python
architecture: mvc
version: "1.0.0"
author: yourname
description: "What this pattern generates"

variables:
  - name: entity            # referenced as {{entity}} in templates
    description: Entity name
    example: User
    transform: PascalCase   # PascalCase | camelCase | kebab-case | snake_case | UPPER_CASE
    required: true

files:
  - path: src/{{entity_kebab}}/{{entity_kebab}}.ts    # path supports variables
    template: entity.ts.hbs                           # file in templates/
    description: Domain entity

rules:
  naming:
    entity: PascalCase
    file: kebab-case

next_steps:
  - "npm install"
  - "See docs at ..."
```

### Template variables (auto-generated for each var)

For a variable `entity=UserProfile`:

| Template var | Value |
|---|---|
| `{{entity}}` | `UserProfile` (with transform applied) |
| `{{entity_pascal}}` | `UserProfile` |
| `{{entity_camel}}` | `userProfile` |
| `{{entity_kebab}}` | `user-profile` |
| `{{entity_snake}}` | `user_profile` |
| `{{entity_upper}}` | `USER_PROFILE` |

### Handlebars helpers

```hbs
{{PascalCase entity}}
{{camelCase entity}}
{{kebabCase entity}}
{{snakeCase entity}}
{{upperCase entity}}
{{lowerCase entity}}
```

---

## Project Structure

```
codeforge/
├── src/
│   ├── cli.ts                    # CLI commands (Commander.js)
│   ├── types/index.ts            # Shared TypeScript types
│   ├── engine/
│   │   ├── loader.ts             # Load + parse YAML patterns
│   │   └── generator.ts          # Handlebars renderer → file writer
│   ├── agent/
│   │   └── ai-agent.ts           # OpenAI integration
│   └── validator/
│       └── schema.ts             # Zod-based pattern validation
├── patterns/
│   ├── typescript/clean-service/ # TS Clean Architecture
│   ├── go/http-server/           # Go Clean Architecture
│   └── python/fastapi/           # Python FastAPI
└── dist/                         # Compiled output (npm run build)
```

---

## Roadmap

- [ ] `codeforge new-pattern` interactive wizard
- [ ] Pattern marketplace / registry
- [ ] `--refactor` mode: AI reads existing code → applies pattern
- [ ] Prisma / GORM / SQLAlchemy repository variants
- [ ] VSCode extension
