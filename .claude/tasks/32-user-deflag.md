# Task 32 — User Deflag (Unflag Song)

**Phase:** 5 — Quality of Life
**Depends on:** 07 (flagging)
**Blocks:** none

---

## Goal

Allow users to remove their own flag from a song. The flag button becomes a toggle: clicking a gray flag opens the flag modal (existing behavior); clicking a red (already-flagged) flag opens an unflag confirmation modal. Suspended songs remain suspended regardless of individual unflags — admin review is still required to reinstate.

---

## Rules

- Any user who has flagged a song can remove their own flag
- Cannot unflag a song you haven't flagged (404)
- Unflagging does NOT auto-reinstate suspended songs (admin-only action)
- The flag count decreases by 1 on unflag
- Unflagging is confirmed via a simple modal (no reason needed)

---

## Server Routes

### Internal API

#### `POST /internal/songs/unflag`

- Input: `{ song_id: number }`
- Auth-gated (requires session)
- Reject if song doesn't exist (404)
- Reject if user hasn't flagged this song (404 "Not flagged")
- Delete from `flags` table: `DELETE FROM flags WHERE song_id = ?1 AND user_id = ?2`
- Return updated flag count: `{ flag_count: number }`
- Does NOT change song status (suspended songs stay suspended)

---

## Shared Types

### `UnflagResult`

```typescript
export interface UnflagResult {
  flag_count: number;
}
```

---

## UI Changes

### FlagButton component

- Remove `disabled={userFlagged}` — button is always clickable (when not own song)
- When `userFlagged=false`: click opens `FlagModal` (existing behavior)
- When `userFlagged=true`: click opens `UnflagModal` (new)
- Add `onUnflag: (songId: number) => void` callback prop
- Keep red color when flagged, but remove `cursor-not-allowed`

### New: UnflagModal component

- Simple confirmation dialog matching FlagModal styling
- Title: "Remove your flag?"
- Description: "Your flag will be removed from this song."
- Buttons: Cancel / "Remove Flag"
- No reason textarea needed

### Voting page (`/voting`)

- Add `unflagMutation` using new `unflagSong` server function
- Pass `onUnflag` callback to `SongGrid` → `SongCard` → `FlagButton`
- On success: optimistically set `user_flagged = false` in query cache

### Playlist page (`/playlist`)

- Same pattern as voting: add `unflagMutation`, pass `onUnflag` through
- On success: optimistically set `user_flagged = false` in query cache

---

## Web Implementation

### Server function: `unflagSong(song_id)`

- File: `packages/web/src/lib/flags.ts`
- Calls `/songs/unflag`
- Input schema: `z.object({ song_id: z.number().int().positive() })`
- Invalidates playlist/voting query cache on success

---

## Acceptance Criteria

- [ ] Flagged songs show clickable red flag button (not disabled)
- [ ] Clicking red flag opens unflag confirmation modal
- [ ] Confirming unflag removes the user's flag from the database
- [ ] Flag count decreases by 1 after unflag
- [ ] UI optimistically updates `user_flagged` to `false`
- [ ] Suspended songs remain suspended after unflag (admin must reinstate)
- [ ] Cannot unflag a song you haven't flagged (error handling)
- [ ] Own songs still show no flag button
- [ ] `pnpm -r typecheck` passes
- [ ] `pnpm -r lint` passes
