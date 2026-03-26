# Mode: `implement`

1. Read the plan file at the path provided in arg2
2. **Identify the design file** from the plan's "Design Reference" section (or derive from plan filename using the task-to-design mapping in the parent command)
3. **Load the design spec** using pencil MCP tools:
   - `get_variables()` for exact color/font values
   - `get_screenshot()` for visual reference — capture screenshots of relevant screen nodes now, before spawning teammates
4. **Partition tasks from the plan** into independent groups by layer/concern (e.g., backend API tasks, frontend UI tasks, shared types/constants). Tasks with dependencies on other tasks must be sequenced — note their blocking relationships explicitly.
5. **Use `/deploy-team-of-agents`** to spawn a team and distribute work:
   - Create one shared task list entry per plan task, including: task title, files to touch, design tokens/screenshot references (for UI tasks), and any blocking dependencies
   - Spawn one teammate per independent task group (e.g., `backend-agent`, `frontend-agent`, `types-agent`)
   - Give each teammate its spawn prompt with: plan context, design file path + extracted tokens for UI work, and the task IDs it owns
   - Teammates self-claim their assigned tasks and work in parallel
   - For UI teammates: require them to compare their output against the `.pen` design screenshot before marking tasks complete
6. **Monitor and coordinate**: after all teammates finish, review task statuses. If any task is blocked or failed, investigate and re-assign or fix before proceeding
7. After all tasks are complete, write an implementation report to `.claude/reports/<plan-basename>-report.md` (e.g., plan `04-add-song.md` → report `04-add-song-report.md`); if no arg2 was provided use `YYYY-MM-DD-<feature-name>-report.md` covering:
   - Tasks completed and their outcomes
   - Any deviations from the plan and why
   - **Design fidelity notes** — any differences between `.pen` design and implementation
   - Files created or modified
   - Known issues or follow-up work needed
