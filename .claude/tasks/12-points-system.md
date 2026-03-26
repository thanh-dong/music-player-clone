# Task 11 — Points System

**Phase:** 2 — Gamification
**Depends on:** Phase 1 complete
**Blocks:** 12 (achievements), 13 (leaderboard), 14 (streaks)

---

## Goal

Track and award points to users for engagement actions. Points are cumulative and displayed on the leaderboard.

---

## Point Rules

| Action | Points |
|---|---|
| Submit a song (added to queue) | +5 |
| Someone votes for your song | +2 per vote received |
| Your song plays (reaches rank #1 and is now-playing) | +10 |

---

## Implementation

### Points are awarded at event time:

1. **Song submitted** → `UPDATE users SET points = points + 5 WHERE slack_id = ?`
2. **Vote cast on a song** → `UPDATE users SET points = points + 2 WHERE slack_id = song.added_by`
   - Also subtract 2 when a vote is toggled off
3. **Song starts playing** → `UPDATE users SET points = points + 10 WHERE slack_id = song.added_by`
   - Triggered when the extension (future) or admin marks a song as now-playing
   - For Phase 2: trigger when song is at rank #1 at midnight (it played today)

### Point deductions
- Vote uncast (toggle off): −2 from song owner
- Song suspended/blacklisted: −5 from submitter (clawback the submission points)

---

## DB Changes

No new table needed — `users.points` column already defined in task 01.

Add a `point_events` log table for audit:
```sql
CREATE TABLE IF NOT EXISTS point_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    TEXT NOT NULL REFERENCES users(slack_id),
  delta      INTEGER NOT NULL,           -- positive or negative
  reason     TEXT NOT NULL,              -- 'song_submitted' | 'vote_received' | 'song_played' | etc.
  ref_id     TEXT,                       -- song_id or vote_id for reference
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

---

## Internal API

#### `POST /internal/points/award`
- Input: `{ user_id, delta, reason, ref_id? }`
- Internal use only (called from other routes, not directly from web)
- Inserts into `point_events`, updates `users.points`

---

## Acceptance Criteria

- [ ] Submitting a song awards +5 to submitter
- [ ] Casting a vote awards +2 to song owner
- [ ] Toggling off a vote deducts −2 from song owner
- [ ] Song suspension deducts −5 from submitter
- [ ] Points reflected correctly on leaderboard
- [ ] `point_events` table logs all changes
- [ ] `pnpm -r typecheck` passes
