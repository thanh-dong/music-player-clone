# Mode: `review`

1. Read the implementation report file at the path provided in arg2
2. Derive the plan file path from the report path (same feature name, in `.claude/plan/`) and read it
3. **Identify the design file** from the plan's "Design Reference" section (or derive using the task-to-design mapping in the parent command)
4. **Load design spec up front**: Use `get_variables()` and `get_screenshot()` on the `.pen` design file — capture this now so teammates can use it
5. **Use `/deploy-team-of-agents`** to spawn a parallel review team with three dedicated reviewers:
   - **`design-reviewer`** — compares design tokens (colors, fonts, spacing) from `get_variables()` against implemented CSS/Tailwind classes; checks component structure against `.pen` node hierarchy; flags visual discrepancies; produces a "Design Fidelity" section
   - **`standards-reviewer`** — uses `/music-player-standards` to audit the implementation files touched in the report for code quality, TypeScript conventions, architecture rules, and validation-checklist compliance
   - **`completeness-reviewer`** — cross-references every task in the plan against the report and source files to verify each task is fully and correctly implemented; flags any missing or partial work
   - Each teammate receives: the plan file content, report file content, design file path + extracted tokens/screenshots, and the list of source files modified (from the report)
6. **Collect findings**: wait for all three reviewers to complete, then consolidate their outputs
7. **Write review findings back to the report file**: Open the report file (arg2) and update its **"Known Issues / Follow-up"** section with all consolidated findings:
   - Design fidelity mismatches (colors, spacing, typography, layout drift) — from design-reviewer
   - Incomplete or incorrectly implemented plan tasks — from completeness-reviewer
   - Code quality issues — from standards-reviewer
   - Any new issues not previously documented
   - Preserve any existing entries already in that section — only append new findings
