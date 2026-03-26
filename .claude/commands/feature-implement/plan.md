# Mode: `plan`

1. Read the task file at the path provided in arg2
2. **Identify the matching design file** using the task-to-design mapping in the parent command. If the task has a UI section (e.g., "UI: Screen X"), look up the corresponding `.pen` file
3. **Extract the design spec** from the `.pen` file using pencil MCP tools:
   - Use `get_variables()` to extract all design tokens (colors, fonts, spacing) into a **Design Reference** table
   - Use `batch_get()` to understand component structure, layout hierarchy, and text content
   - Use `get_screenshot()` to capture visual reference of the screen
4. Use the `/writing-plans` skill to create a comprehensive implementation plan that includes:
   - A **"Design Reference"** section with the design file path, variables table, and layout description
   - UI tasks that reference specific design elements (colors, spacing, typography from the `.pen` file)
5. Save the plan file into `.claude/plan/` directory (create directory if needed)
6. Name the plan file using the **same base filename as the task file** (e.g., task `04-add-song.md` → plan `04-add-song.md`)
   - If no arg2 is provided, derive the name as `YYYY-MM-DD-<feature-name>.md`
7. After saving, offer the execution choice as described in the writing-plans skill
