# Plan: Lucky Skip (Data Model Only)

**Task spec:** `.claude/tasks/16-lucky-skip-model.md`
**Phase:** 2 — Gamification
**UI:** None (backend only, no design file)

---

## Summary

Build the backend foundation for Lucky Skip: an ISO week helper, two internal API routes (`/skips/use` and `/skips/status`), and an updated playlist sort query that pushes skipped songs to the end. The `skips` table already exists in `SCHEMA_V2`.

---

## Task 1: Add `isoWeekHCM()` helper to `time.ts`

**File:** `packages/server/src/lib/time.ts`

Add an `isoWeekHCM()` function that returns the current ISO week in `"YYYY-Www"` format (e.g., `"2026-W09"`) using the `Asia/Ho_Chi_Minh` timezone.

**Implementation:**
- Convert current time to HCM timezone date
- Compute ISO week number using the standard algorithm (Thursday-based: the week containing the year's first Thursday is week 1)
- Return formatted string `YYYY-Www` with zero-padded week number
- Export with explicit return type `: string`

**Tests:** `packages/server/src/lib/time.test.ts`
- Returns a string matching `/^\d{4}-W\d{2}$/`
- Week number is between 01 and 53

---

## Task 2: Add shared constant `WEEKLY_SKIP_LIMIT`

**File:** `packages/shared/src/constants.ts`

Add:
```typescript
export const WEEKLY_SKIP_LIMIT = 1;
```

This constant enforces the 1-skip-per-ISO-week limit.

---

## Task 3: Add `Skip` and `SkipStatus` types to shared types

**File:** `packages/shared/src/types.ts`

Add:
```typescript
export interface Skip {
  song_id: number;
  user_id: string;
  iso_week: string;
  created_at: string;
}

export interface SkipStatus {
  used: boolean;
  iso_week: string;
  skip_song_id?: number;
}

export interface SkipUseResult {
  success: true;
  skips_remaining: number;
}
```

Re-export from `packages/shared/src/index.ts` if not already using a barrel export.

---

## Task 4: Add `POST /internal/skips/use` route

**File:** `packages/server/src/routes/internal.ts`

**Schema (module-scoped):**
```typescript
const skipUseSchema = z.object({
  session_id: z.string().uuid(),
  song_id: z.number().int().positive(),
});
```

**Route:** `app.post("/skips/use", authMiddleware, async (c): Promise<Response> => { ... })`

**Logic:**
1. Parse body via `validateBody(skipUseSchema, c.get("body"), c)`
2. Get authenticated user from `c.get("user")`
3. Compute current ISO week via `isoWeekHCM()`
4. Verify the song exists, is active, and belongs to today's date
5. Check `skips` table for existing skip with `(user_id, iso_week)` — if exists, return `409` with error `"Skip already used this week"`
6. Insert into `skips (song_id, user_id, iso_week)`
7. Return `{ success: true, data: { skips_remaining: 0 } }`

**Error cases:**
- 400: Invalid input (Zod validation)
- 401: Unauthorized (authMiddleware)
- 404: Song not found or not active today
- 409: Skip already used this week

---

## Task 5: Add `POST /internal/skips/status` route

**File:** `packages/server/src/routes/internal.ts`

**Schema (module-scoped):**
```typescript
const skipStatusSchema = z.object({
  session_id: z.string().uuid(),
});
```

**Route:** `app.post("/skips/status", authMiddleware, async (c): Promise<Response> => { ... })`

**Logic:**
1. Parse body via `validateBody(skipStatusSchema, c.get("body"), c)`
2. Get authenticated user from `c.get("user")`
3. Compute current ISO week via `isoWeekHCM()`
4. Query `skips` table for row matching `(user_id, iso_week)`
5. If row exists: return `{ success: true, data: { used: true, iso_week, skip_song_id: row.song_id } }`
6. If no row: return `{ success: true, data: { used: false, iso_week } }`

---

## Task 6: Update `/playlist/today` query to deprioritize skipped songs

**File:** `packages/server/src/routes/internal.ts` (existing route at ~line 1012)

**Change the SQL query** to LEFT JOIN `skips` and sort skipped songs to the end:

```sql
SELECT
  s.id, s.youtube_id, s.title, s.thumbnail_url,
  s.added_by,
  u.display_name AS added_by_name,
  COUNT(DISTINCT v.user_id) AS vote_count,
  s.created_at,
  MAX(CASE WHEN f.user_id = ?1 THEN 1 ELSE 0 END) AS user_flagged,
  CASE WHEN sk.song_id IS NOT NULL THEN 1 ELSE 0 END AS is_skipped
FROM songs s
LEFT JOIN votes v ON v.song_id = s.id
LEFT JOIN flags f ON f.song_id = s.id
LEFT JOIN skips sk ON sk.song_id = s.id
JOIN users u ON u.slack_id = s.added_by
WHERE s.date = ?2 AND s.status = 'active'
GROUP BY s.id
ORDER BY is_skipped ASC, vote_count DESC, s.created_at ASC
```

**Note:** The `is_skipped` column is used only for ordering. It is NOT added to the `PlaylistRow` type or response — the response shape remains unchanged.

Also update the `PlaylistRow` type to include `is_skipped: number` for the query result typing, but exclude it from the response mapping.

---

## Task 7: Write tests for skip routes

**File:** `packages/server/src/routes/internal.skips.test.ts` (new file)

Follow existing test patterns from `internal.votes.test.ts`:
- Same helper functions: `createSession()`, `seedSong()`, `post()`
- Use random UUIDs for user IDs to achieve test isolation

**Test cases for `POST /internal/skips/use`:**
1. Successfully uses a skip — returns 200 with `{ success: true, data: { skips_remaining: 0 } }`
2. Second skip in same week returns 409 with error message
3. Missing session_id returns 400
4. Invalid song_id returns 400
5. Non-existent song returns 404
6. Unauthenticated request returns 401

**Test cases for `POST /internal/skips/status`:**
1. Returns `used: false` when no skip used this week
2. Returns `used: true` with `skip_song_id` after a skip is used
3. Unauthenticated request returns 401

**Test cases for playlist ordering (skipped songs):**
1. Skipped song appears after non-skipped songs in `/playlist/today` response

---

## Task 8: Write tests for `isoWeekHCM()`

**File:** `packages/server/src/lib/time.test.ts` (existing file — append)

**Test cases:**
1. Returns string matching `/^\d{4}-W\d{2}$/` format
2. Week number is between 01 and 53

---

## Task 9: Typecheck verification

Run `pnpm -r typecheck` to ensure no type errors across all packages.

---

## Acceptance Criteria Mapping

| Criterion | Task |
|---|---|
| `skips` table created and accessible | Already exists in SCHEMA_V2 (verified) |
| `POST /internal/skips/use` correctly records skip and enforces 1/week limit | Task 4, Task 7 |
| Skipped song moved to end of queue in playlist ordering | Task 6, Task 7 |
| Second skip attempt in same week returns error | Task 4, Task 7 |
| `pnpm -r typecheck` passes | Task 9 |

---

## Files Created/Modified

| File | Action |
|---|---|
| `packages/server/src/lib/time.ts` | Modify — add `isoWeekHCM()` |
| `packages/server/src/lib/time.test.ts` | Modify — add `isoWeekHCM` tests |
| `packages/shared/src/constants.ts` | Modify — add `WEEKLY_SKIP_LIMIT` |
| `packages/shared/src/types.ts` | Modify — add `Skip`, `SkipStatus`, `SkipUseResult` |
| `packages/server/src/routes/internal.ts` | Modify — add skip routes, update playlist query |
| `packages/server/src/routes/internal.skips.test.ts` | Create — skip route tests |
