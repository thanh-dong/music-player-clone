# Task 15 — Lucky Skip (Data Model Only)

**Phase:** 2 — Gamification
**Depends on:** Phase 1 complete
**Blocks:** 20 (lucky-skip-ui, Phase 4)

---

## Goal

Build the data model and server-side logic for Lucky Skip. UI is deferred to Phase 4 (depends on browser extension). This task only creates the backend foundation.

---

## Rules

- Each user gets 1 Lucky Skip per ISO week
- Using a skip marks the current song and advances the queue
- Skip is recorded in the `skips` table
- Skipped song is moved to the end of today's queue (not removed)

---

## DB

`skips` table already defined in task 01:
```sql
skips (song_id, user_id, iso_week, created_at)
PRIMARY KEY (user_id, iso_week)   -- 1 skip per user per week
```

---

## Internal API (backend only, no web UI yet)

#### `POST /internal/skips/use`
- Input: `{ song_id: number }`
- Auth-gated
- Check: user has not already used skip this week (`iso_week = current_iso_week()`)
- Insert into `skips` table
- Effect: song gets a large negative vote adjustment for ordering purposes
  - Add a `skip_penalty` column to songs, or handle in sort query
  - Simplest approach: songs with a skip entry are sorted to the end regardless of votes
- Returns: `{ success: true, skips_remaining: 0 }`

#### `POST /internal/skips/status`
- Input: none (uses current user from session)
- Returns: `{ used: boolean, iso_week: string, skip_song_id?: number }`

---

## Helper

```typescript
// packages/server/src/lib/time.ts
export function currentISOWeek(): string {
  // Returns "2026-W08" format
  const now = new Date()
  // ISO week calculation...
}
```

---

## Queue Sort Update

Update `/internal/playlist/today` query to deprioritize skipped songs:

```sql
SELECT s.*, COUNT(v.user_id) as vote_count,
  CASE WHEN sk.song_id IS NOT NULL THEN 1 ELSE 0 END as is_skipped
FROM songs s
LEFT JOIN votes v ON v.song_id = s.id
LEFT JOIN skips sk ON sk.song_id = s.id
WHERE s.date = ? AND s.status = 'active'
GROUP BY s.id
ORDER BY is_skipped ASC, vote_count DESC, s.created_at ASC
```

---

## Acceptance Criteria

- [ ] `skips` table created and accessible
- [ ] `POST /internal/skips/use` correctly records skip and enforces 1/week limit
- [ ] Skipped song moved to end of queue in playlist ordering
- [ ] Second skip attempt in same week returns error
- [ ] `pnpm -r typecheck` passes
