# Task 47: Reset Votes to 1 When Song Is Re-added (from History or Otherwise)

## Goal

When a previously played/removed/suspended song is re-added to today's queue (e.g. via the "Add from History" button in Task 43), its vote count must reset to exactly 1 — the submitter's auto-vote — rather than carrying over stale votes from a prior session.

## Background

`addSongCore` in `packages/server/src/lib/add-song.ts` handles two cases:

1. **Fresh add** (`existing === null`): Inserts a new song row. Auto-vote `INSERT OR IGNORE` runs cleanly → 1 vote. ✅
2. **Reactivation** (`existing !== null`): Updates the existing row (`played = 0`, `sort_position = NULL`, `status = 'active'`). Then `INSERT OR IGNORE INTO votes` silently skips if the submitter's vote row still exists. Other users' votes from the previous session are also left intact.

Result: a reactivated song can re-enter the queue with multiple stale votes instead of starting fresh at 1.

## Root Cause

In the `if (existing)` branch of `addSongCore`, there is no vote-clearing step before the auto-vote insert. The `INSERT OR IGNORE` only protects against a duplicate key error; it does not remove pre-existing votes from other users.

## Fix

Add a single `DELETE FROM votes WHERE song_id = ?1` statement inside the `if (existing)` branch, before the auto-vote `INSERT OR IGNORE`. This ensures:

- All stale votes for the reactivated song are removed.
- The auto-vote INSERT always runs and gives the submitter exactly 1 vote.
- Fresh song adds (the `else` branch) are completely unaffected.

## Files to Change

- `packages/server/src/lib/add-song.ts`
  - Inside the `if (existing)` block (after the UPDATE RETURNING), add:
    ```ts
    // Clear stale votes so the song re-enters with a fresh count of 1
    db.prepare("DELETE FROM votes WHERE song_id = ?1").run(song.id);
    ```
  - The existing `INSERT OR IGNORE INTO votes` line that follows already handles the auto-vote correctly once old votes are cleared.

## Files to Reference

- `packages/server/src/lib/add-song.ts` — full `addSongCore` implementation
- `packages/server/src/routes/internal/playlist.ts` — `mark-played` handler for the same vote-clearing pattern (`DELETE FROM votes WHERE song_id = ?1`)

## Acceptance Criteria

- [ ] Re-adding a song that previously had N votes results in vote count = 1
- [ ] Freshly added songs (no prior record) are unaffected — still start at 1 vote
- [ ] The auto-vote row belongs to the current submitter (not the original submitter)
- [ ] No TypeScript errors, no lint errors
- [ ] Existing server tests pass
