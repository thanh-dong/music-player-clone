## Verification Scripts

These scripts verify that the context-loading pipeline works end-to-end: from rule files existing on disk to those rules actually shaping generated code.

## Test Mindset

Traditional tests verify application code. These scripts verify something different: the development environment itself. The question is not "does the app work?" but "does the generated code follow the rules we wrote?"

This creates a two-layer verification model:

```
Layer 1 (infrastructure):  Do the rule files exist, resolve, and load?
Layer 2 (behavior):        Does generated code follow those loaded rules?
```

Layer 1 passing is necessary but not sufficient. A rule file can exist on disk yet have zero effect on code generation if it is malformed, misplaced, or ignored. Layer 2 closes that gap by generating code, then auditing it for compliance.

## Scripts

### verify-context-loading.sh

Layer 1. Checks that all context-loading infrastructure is intact.

11 checks covering:
- CLAUDE.md line count and format
- Reference doc targets exist
- Symlinks resolve (and survive git stash)
- Rule files have correct frontmatter (global vs scoped)
- Glob patterns match real source files
- SKILL.md has required fields
- No orphaned references
- Rule sections map to standards.md

```bash
bash scripts/verify-context-loading.sh
```

### verify-ai-compliance.sh

Layer 2. Audits generated code snippets against the loaded rules.

Grep-based checks across 4 generated files in `tmp/`. Each check is either a positive assertion (pattern must exist) or a negative assertion (anti-pattern must be absent).

The 4 test scopes:

| Scope | File | Rules tested |
|-------|------|-------------|
| Server | `tmp/gen-server-route.ts` | Hono sub-app, validate() tuple, c.json() envelope, status codes |
| Web | `tmp/gen-track-card.tsx` | Named props, createServerFn chain, Record variants, guard clauses |
| Shared | `tmp/gen-shared-types.ts` | Type aliases, UPPER_SNAKE_CASE constants, zero deps |
| Architecture | `tmp/gen-query-helpers.ts` | TanStack Query, staleTime, module boundaries |

```bash
bash scripts/verify-ai-compliance.sh
```

This script requires `tmp/gen-*.ts` and `tmp/gen-*.tsx` files to exist. Those files are generated during the compliance verification session and are disposable afterward.

## How to Run

Run both layers from the monorepo root:

```bash
# Layer 1: infrastructure
bash scripts/verify-context-loading.sh

# Layer 2: behavior (requires tmp/ snippets)
bash scripts/verify-ai-compliance.sh
```

Both scripts exit 0 on full pass, exit 1 on any failure.

## When to Run

- After modifying any file under `.claude/rules/`
- After editing `CLAUDE.md`, `docs/code-standards/standards.md`, or `docs/architecture.md`
- After adding or removing symlinks in `.claude/skills/`
- After a major context-loading config change

Layer 2 requires regenerating the `tmp/` snippets if rule content changes. Regenerate them, then re-run the audit.

## Adding New Checks

Both scripts use the same pattern. To add a check:

For `verify-context-loading.sh`, use `pass` / `fail`:

```bash
if [ -f "some/file.md" ]; then
  pass "File exists"
else
  fail "File missing"
fi
```

For `verify-ai-compliance.sh`, use `assert_present` / `assert_absent`:

```bash
assert_present "$FILE" "pattern"    "Description of what must be present"
assert_absent  "$FILE" "bad_pattern" "Description of what must be absent"
```
