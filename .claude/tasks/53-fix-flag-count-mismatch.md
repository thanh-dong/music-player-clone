# Task 53: Fix Flag Count Mismatch in Admin Flagged Songs Panel

## Problem

In the admin "Under Watch" / "Suspended" panel, the flag count badge on a song (e.g. "4 flags") shows a different number than the actual list of flag reports shown when expanded (e.g. 5 individual flaggers listed).

## Root Cause

In `packages/server/src/routes/internal/songs.ts`, the `POST /flag` endpoint inserts a new flag into the DB and returns the updated `flag_count`, but **never calls `broadcastFlaggedUpdated()`**.

- The unflag route does call `broadcastFlaggedUpdated()` (line 263).
- The flag route does **not** (lines 148–207).

Since `broadcastFlaggedUpdated()` is what triggers the `flagged:updated` Socket.IO event, and `flagged:updated` is what causes the frontend to invalidate `["admin-flagged-songs"]` cache (in `useRealtimeQueue.ts` line 53), the admin panel never refreshes when a new flag is added.

The detail endpoint (`/detail`) fetches fresh data from the DB on demand, so it always shows the true count. This creates a mismatch: badge shows stale count from cache, expanded list shows fresh count from DB.

## Fix

Add `broadcastFlaggedUpdated()` to the `/flag` route in `packages/server/src/routes/internal/songs.ts`, unconditionally after inserting the flag (regardless of whether the song was suspended).

### File: `packages/server/src/routes/internal/songs.ts`

After line 201 (end of the `if (flagCount >= getFlagThreshold() ...)` block), and before `return c.json(...)`, add:

```ts
broadcastFlaggedUpdated();
```

This mirrors what the unflag route already does.

## Test Plan

1. Run `pnpm test:server` — existing tests should still pass.
2. Manually: Open admin flagged panel. Have a user flag a song. Verify the badge count on the admin panel updates in real-time without a page refresh.
3. Verify the badge count matches the number of items shown in the expanded flagger list.

## Files

- `packages/server/src/routes/internal/songs.ts` — add `broadcastFlaggedUpdated()` call in `/flag` handler
