# Mode: `fix`

Fix mode is a streamlined workflow for diagnosing and fixing bugs in already-implemented features. It combines investigation, planning, implementation, and verification into a single pass.

**Parsing arg2:** Split arg2 on the first space. The first token is the `<feature-keyword>` (used to look up the design file, plan file, and report file). Everything after the first space is the `<bug-description>`.

**Resolving `<feature-filename>`:** The `<feature-keyword>` maps to a `<feature-filename>` — the numbered prefix form from the task-to-design mapping table in the parent command (e.g., keyword `voting` → filename `05-voting`, keyword `add-song` → filename `04-add-song`). If ambiguous, check which file actually exists in `.claude/plan/`.

## Phase 1: Investigate

1. **Resolve context files** from the feature keyword using the task-to-design mapping:
   - Design file: look up from the mapping table (e.g., `voting` → `designs/screen-4-voting.pen`)
   - Plan file: `.claude/plan/<feature-filename>.md` (e.g., `05-voting.md`)
   - Report file: `.claude/reports/<feature-filename>-report.md` (if it exists)
2. **Read the plan file** (if it exists) to understand the intended behavior and architecture. If no plan file exists, skip this step — rely on the design file and code as the source of truth
3. **Read the report file** (if it exists) to check for known issues or deviations already documented
4. **Load the design spec** using pencil MCP tools:
   - `get_variables()` for exact color/font/spacing values
   - `batch_get()` to get top-level nodes and component structure — identify the main screen frame node
   - `get_screenshot()` using the screen frame's node ID for visual reference of the intended design
5. **Read the current implementation** — use the plan file's file list and the route path to locate relevant source files. If no plan file exists, use `Glob` and `Grep` to find source files matching the route path and feature keyword
6. **Diagnose the bug** — compare the bug description against:
   - The design spec (is it a design drift issue?)
   - The plan (was the plan followed correctly?)
   - The code (logic error, wrong values, missing handling?)
7. **Write a diagnosis summary** documenting:
   - Root cause of the bug
   - Which files need changes
   - What the correct behavior should be (from design/plan)

## Phase 2: Fix Plan

8. **Create a fix plan** saved to `.claude/plan/<feature-filename>-fix.md` (e.g., `05-voting-fix.md`). If a fix plan already exists, append a numeric suffix: `-fix-2.md`, `-fix-3.md`, etc. The fix plan must include:
   - **Bug description** (from arg2)
   - **Root cause** (from diagnosis)
   - **Design Reference** section with design file path, relevant variables, and screenshot references
   - **Fix tasks** — scoped narrowly to only what needs to change. Each task specifies:
     - File(s) to modify
     - What to change and why
     - Expected result after the change
   - **Verification steps** — how to confirm the fix works

## Phase 3: Implement

9. Use the `/subagent-driven-development` skill to implement the fix plan task-by-task
10. Dispatch fresh subagent per task, review between tasks
11. **For each task**, include in the subagent prompt:
    - The bug description and root cause
    - The design file path and relevant design tokens
    - Specific before/after expectations
12. **After each task completes**, verify the change addresses the root cause — do not move on if it doesn't

## Phase 4: Verify

13. **Design fidelity check**: Use `get_screenshot()` on the design file's screen frame node, then compare the design's colors, layout, and typography against the actual Tailwind classes and values in the modified source files to confirm the fix matches the intended design
14. **Run type checking**: `pnpm -r typecheck` to ensure no type errors were introduced
15. **Run linting**: `pnpm -r lint` to ensure code standards are maintained
16. **Write a fix report** to `.claude/reports/<feature-filename>-fix-report.md` (matching the fix plan name) covering:
    - Bug description and root cause
    - Fix tasks completed and their outcomes
    - **Design fidelity notes** — confirmation that the fix matches the `.pen` design
    - Files modified
    - Verification results (typecheck, lint)
    - Any remaining issues or follow-up work
