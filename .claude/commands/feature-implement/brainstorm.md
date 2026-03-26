# Mode: `brainstorm`

Use the `/brainstorming` skill to explore the feature idea described in arg2. Follow the skill's full checklist:

1. **Explore project context** — check files, docs, recent commits to understand current state
2. **Ask clarifying questions** — one at a time, understand purpose/constraints/success criteria
3. **Propose 2-3 approaches** — with trade-offs and your recommendation
4. **Present design** — in sections scaled to complexity, get user approval after each section
5. **Write task file** — determine next task number from `.claude/tasks/`, save to `.claude/tasks/NN-feature-name.md`
6. **Transition to planning** — after the task file is written, invoke the `/writing-plans` skill to create the implementation plan

**Important:** Do NOT auto-commit the task file. Leave it as an unstaged change for the user to review and commit manually.
