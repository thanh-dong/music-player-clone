# Task 13 — Leaderboard

**Phase:** 2 — Gamification
**Depends on:** 11 (points-system), 12 (achievements)
**Blocks:** —

---

## Goal

Build the Leaderboard screen showing top users by points across three time ranges. Display achievements panel alongside the rankings.

---

## UI: Screen 5 — Leaderboard (`/leaderboard`)

From the design:
- **Header:** "Leaderboard" with tabs: This Week | This Month | All Time
- **Left panel: Top Voters list**
  - Rank # (colored: gold #1, silver #2, bronze #3)
  - User avatar
  - Display name + point total
  - Most recent achievement badge (e.g. "DJ of the Week", "Crowd Pleaser")
- **Right panel: Achievements**
  - 6 achievement cards with icon, name, description, awarded-to user

---

## Data

### Leaderboard Rankings

| Tab | Query |
|---|---|
| This Week | Sum points earned Mon–Sun of current week |
| This Month | Sum points earned this calendar month |
| All Time | `users.points` total |

For This Week / This Month: use `point_events` table filtered by `created_at` range.

### Achievements Panel

Shows the most recently awarded instance of each achievement type:
- Badge icon + name
- Description of what earns it
- "Awarded to @{display_name}" — the most recent recipient

---

## Internal API

#### `POST /internal/leaderboard/rankings`
- Input: `{ period: 'week' | 'month' | 'all' }`
- Returns top 20 users with:
  - `rank`, `slack_id`, `display_name`, `avatar_url`, `points`, `latest_achievement`
- For `week`/`month`: compute from `point_events` table
- For `all`: read from `users.points`

#### `POST /internal/leaderboard/achievements`
- Returns latest recipient of each achievement type
- Returns: array of `{ type, name, description, icon, latest_user: { display_name, avatar_url, earned_at } }`

---

## Web Implementation

### Route: `/leaderboard` (`routes/leaderboard.tsx`)
- Loader: fetch rankings (default: week) + achievements
- Tab switching: refetch with new period (TanStack Query)
- Rank medal colors: #1 = gold (`$yellow-accent`), #2 = silver, #3 = bronze
- Achievement cards match design's right panel

---

## Acceptance Criteria

- [ ] Leaderboard shows correct rankings for each period
- [ ] Switching tabs updates rankings without full page reload
- [ ] #1, #2, #3 ranks show distinct medal colors
- [ ] Achievement badges shown on user rows
- [ ] Achievements panel shows latest recipient of each type
- [ ] `pnpm -r typecheck` passes
