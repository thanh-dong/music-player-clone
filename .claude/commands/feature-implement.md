# Feature Implement

## Arguments

- `$ARGUMENTS` — two arguments separated by space:
  - **arg1**: `brainstorm` | `plan` | `implement` | `review` | `fix`
  - **arg2**: file path or description:
    - `brainstorm` — free-text description of the new feature
    - `plan` — task spec file path
    - `implement` — plan file path
    - `review` — implementation report file path (`.claude/reports/...`)
    - `fix` — `<feature-keyword> <bug description>`

## Design Files

All UI features have a corresponding `.pen` design file in `designs/`. These are the **source of truth** for layout, colors, typography, spacing, and component structure.

### Task-to-Design Mapping

| Task keyword | Design file | Route |
|---|---|---|
| `dashboard` / `10-dashboard` | `designs/screen-1-dashboard.pen` | `/` |
| `playlist` / `queue` / `06-playlist` | `designs/screen-2-playlist-queue.pen` | `/playlist` |
| `add-song` / `04-add-song` | `designs/screen-3-add-song.pen` | `/add` |
| `voting` / `05-voting` | `designs/screen-4-voting.pen` | `/voting` |
| `leaderboard` / `14-leaderboard` | `designs/screen-5-leader-board.pen` | `/leaderboard` |
| `blacklist` / `08-blacklist` | `designs/screen-6-blacklist.pen` | `/blacklist` |
| `login` / `02-slack-oauth` | `designs/screen-7-login.pen` | `/login` |

Shared component library: `designs/components.pen`

### How to Read `.pen` Files

Use the **pencil MCP tools** — never `Read` or `Grep`:
1. `get_variables(filePath)` — extract design tokens (colors, fonts, spacing)
2. `batch_get(filePath, patterns)` — read node structure and components
3. `get_screenshot(filePath, nodeId)` — visual reference for layout verification

## Instructions

Parse `$ARGUMENTS` to extract arg1 (mode) and arg2. Load only the matching mode file:

| arg1 | Mode reference |
|---|---|
| `brainstorm` | @feature-implement/brainstorm.md |
| `plan` | @feature-implement/plan.md |
| `implement` | @feature-implement/implement.md |
| `review` | @feature-implement/review.md |
| `fix` | @feature-implement/fix.md |
