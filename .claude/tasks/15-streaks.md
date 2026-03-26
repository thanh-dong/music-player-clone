# Task 14 — Streak Tracking

**Phase:** 2 — Gamification
**Depends on:** 11 (points-system)
**Blocks:** —

---

## Goal

Track consecutive days each user submits at least one song. Display streak on leaderboard and dashboard. Award Streak Keeper achievement at 5-day milestone.

---

## Rules

- Streak = number of consecutive calendar days (HCM timezone) on which the user submitted at least 1 song
- Streak is incremented at daily reset if the user submitted at least 1 song today
- Streak resets to 0 if the user had no submissions on the previous day
- Streak is NOT broken by weekends — it's calendar days, not workdays

---

## DB

`users.streak_days` and `users.last_active_date` already defined in task 01.

`last_active_date` = the last HCM date on which the user submitted a song.

---

## Streak Update Logic (runs at daily reset)

```typescript
// For each user who submitted at least 1 song today:
const today = todayHCM()
const yesterday = addDays(today, -1)  // YYYY-MM-DD arithmetic

if (user.last_active_date === yesterday) {
  // Consecutive day — increment streak
  streak_days += 1
} else {
  // Gap or first day — reset to 1
  streak_days = 1
}

last_active_date = today

// Check Streak Keeper achievement
if (streak_days >= 5 && !already_awarded_streak_keeper) {
  award achievement 'streak_keeper'
}
```

```typescript
// For each user who did NOT submit today:
// Streak breaks — reset to 0 (but keep last_active_date as-is)
if (user.last_active_date !== today) {
  streak_days = 0
}
```

---

## Display

- **Leaderboard**: show flame icon + streak count next to user name if streak >= 3
- **Dashboard stats**: show current user's streak in the stats cards area
- **Streak Keeper badge**: shown on leaderboard row when achievement earned

---

## Acceptance Criteria

- [ ] Streak increments on consecutive daily submissions
- [ ] Streak resets if user misses a day
- [ ] Streak Keeper achievement awarded at 5-day streak
- [ ] `users.streak_days` correctly updated at midnight reset
- [ ] Streak displayed on leaderboard for users with streak >= 3
- [ ] `pnpm -r typecheck` passes
