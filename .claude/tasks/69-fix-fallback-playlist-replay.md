# Task 69 — Fix: Fallback Playlist Silent Play Failure

## Status: Ready

## Problem

When today's queue is empty, the app shows yesterday's playlist as a fallback. If an admin
clicks a song to play it, nothing happens — no audio, no error. The server returns a 404
because the `play-song` endpoint queries with `AND s.date = <today>`, but fallback songs
have `date = <yesterday>`.

## Root Cause

`packages/server/src/routes/internal/admin-playback.ts` ~line 73:
```sql
WHERE s.id = ?1 AND s.date = ?2 AND s.status IN ('active', 'played')
```
`?2` is always `todayHCM()`. Fallback songs are real rows in the `songs` table with
yesterday's date — they exist, but the date filter excludes them.

Same date guard exists in `mark-played` inside
`packages/server/src/routes/internal/playlist.ts` — it must also be fixed so points are
awarded when a fallback song finishes.

## Chosen Approach: Lift the date constraint (Approach A)

Remove `AND s.date = ?2` from the `play-song` query. The song ID + status check is
sufficient validation. The admin auth guard on the route already limits who can call it.

The `mark-played` endpoint date guard must be treated consistently: either remove it too,
or skip awarding points for fallback replays. Since points should be awarded on a genuine
replay, remove it there as well.

## Behaviour After Fix

- Today's queue empty → fallback shows → admin clicks a song → it plays normally for all users
- Today's queue empty → fallback shows → user adds a new song → fallback auto-dismissed,
  today's queue takes over (no conflict — the fallback is display-only)
- `mark-played` succeeds for the replayed song and awards points as usual

## Acceptance Criteria

- [ ] Admin can play any song from the fallback playlist; audio starts and NowPlayingBar updates
- [ ] `mark-played` succeeds for fallback songs (points awarded on completion)
- [ ] Normal today's-queue playback is unaffected
- [ ] No regressions on pause / resume / seek / stop
- [ ] Existing server tests pass

## Files to Change

| File | Change |
|------|--------|
| `packages/server/src/routes/internal/admin-playback.ts` | Remove `AND s.date = ?2` from play-song query; remove `today` variable if unused |
| `packages/server/src/routes/internal/playlist.ts` | Remove date guard in `mark-played` handler |

## Out of Scope

- UI changes (FallbackBanner wording, disabled states) — not needed; playback now works
- Re-inserting fallback songs into today's table — unnecessary complexity
- Allowing non-admin users to trigger playback — that's a separate access-control decision
