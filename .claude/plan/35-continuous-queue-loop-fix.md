# Fix Plan: 35-continuous-queue-loop — Song doesn't advance when multiple songs have 0 votes

## Bug Description

When 2+ songs have 0 votes, the queue orders by `created_at ASC`. After a song finishes and its votes are deleted, it keeps `created_at` from its original insert time — making it still rank #1 among 0-vote songs. `checkNowPlaying()` sees the same song ID as `now_playing_id` and returns without advancing.

**Result:** Only 1 song plays on repeat. The queue never advances to the next song.

## Root Cause

In `audio-advance.ts`, after deleting votes:
```sql
DELETE FROM votes WHERE song_id = ?1
```

The queue re-ranks via `ORDER BY vote_count DESC, s.created_at ASC`. Song A (just played) still has the oldest `created_at`, so it stays rank #1. `checkNowPlaying()` early-returns because `top.id === previousId`.

## Design Reference

No design file involved — this is pure server logic.

## Fix Tasks

### Task 1: Update `created_at` on the just-played song in `audio-advance.ts`

**File:** `packages/server/src/lib/audio-advance.ts`

After `DELETE FROM votes WHERE song_id = ?1`, add:
```sql
UPDATE songs SET created_at = CURRENT_TIMESTAMP WHERE id = ?1
```

This bumps the song's `created_at` to now, making it sort **last** among all 0-vote songs. The next oldest song rises to rank #1 and `checkNowPlaying()` advances to it.

**Expected result:** Song A finishes → votes deleted → `created_at` updated to now → song B (older `created_at`) becomes rank #1 → auto-advances to song B.

### Task 2: Update tests in `audio-advance.test.ts`

**File:** `packages/server/src/lib/audio-advance.test.ts`

Add a test verifying that after `handleAudioFinished()`, the just-played song's `created_at` is updated to be later than other songs. Also add/update the "queue re-orders with just-played song at bottom" test.

## Verification Steps

1. Run `bun test packages/server/src/lib/audio-advance.test.ts` — all tests pass
2. Run `pnpm -r typecheck` — 0 errors
3. Run `pnpm -r lint` — 0 errors
