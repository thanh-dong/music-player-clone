# Task 12 — Achievements

**Phase:** 2 — Gamification
**Depends on:** 11 (points-system)
**Blocks:** 13 (leaderboard)

---

## Goal

Award achievement badges to users when they meet specific milestones. Badges are displayed on the leaderboard and user profiles.

---

## Achievement Definitions

| Badge ID | Name | Condition | Frequency |
|---|---|---|---|
| `dj_of_week` | DJ of the Week | Most points in the current week | Weekly (awarded Monday) |
| `crowd_pleaser` | Crowd Pleaser | Most votes received on their songs in a single day | Daily |
| `early_bird` | Early Bird | First song submitted on a given day | Daily |
| `genre_master` | Genre Master | Submitted songs in 5+ different genres | One-time |
| `streak_keeper` | Streak Keeper | Submitted songs 5 consecutive days | Milestone |
| `hot_streak` | Hot Streak | 3+ of their songs played back-to-back (consecutive rank positions) | One-time |
| `comeback_kid` | Comeback Kid | A song starts in bottom 50% by votes but climbs to rank #1 by end of day | One-time |

---

## Achievement Check Logic

Achievements are evaluated:
- **DJ of the Week**: runs at midnight on Monday (weekly cron)
- **Crowd Pleaser**: runs at midnight daily (daily reset)
- **Early Bird**: awarded immediately when first song of the day is submitted
- **Genre Master**: checked on every song submission (when user has 5+ distinct genres)
- **Streak Keeper**: checked at daily reset (streak_days reaches 5+)
- **Hot Streak**: checked when playlist order is computed (3 consecutive songs from same user)
- **Comeback Kid**: checked at daily reset (compare initial rank vs final rank)

---

## DB

`achievements` table already defined in task 01.

Achievements can be awarded multiple times (e.g., Early Bird every day) — each is a new row.

---

## Internal API

#### `POST /internal/achievements/check`
- Input: `{ trigger: 'song_submitted' | 'daily_reset' | 'weekly_reset', user_id?: string }`
- Runs relevant achievement checks
- Awards new achievements as needed
- Returns newly awarded achievements

#### `POST /internal/achievements/user`
- Input: `{ user_id: string }`
- Returns all achievements for a user, grouped by type with count

---

## Web: Achievement Display

Badges shown as chips on:
- Leaderboard user rows (most recent badge)
- User profile (all badges with dates)

Badge chip design matches `Component/Badge` from design system (yellow accent, trophy icon).

---

## Acceptance Criteria

- [ ] Early Bird awarded to first submitter each day
- [ ] DJ of the Week awarded to top weekly points earner on Monday
- [ ] Streak Keeper awarded after 5 consecutive days
- [ ] Genre Master awarded when user reaches 5 distinct genres
- [ ] Achievements stored in DB with timestamp
- [ ] User can earn Early Bird multiple days (multiple rows, not de-duped)
- [ ] `pnpm -r typecheck` passes
