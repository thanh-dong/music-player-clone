# Task 35 — Continuous Queue Loop (Remove Replay Mode)

**Phase:** 5 — Polish & Refinements
**Depends on:** 28 (auto-advance), 30 (replay-auto-next)
**Branch:** `feat/35-continuous-queue-loop`

---

## Goal

Replace the current "played/replay" status model with a continuous looping queue. When a song finishes playing, its votes are deleted (resetting vote count to 0) so it sinks to the bottom of the active queue. The song stays `status = 'active'` so users can re-vote it back up. When all songs have 0 votes, the oldest submitted song becomes rank #1 and plays next — creating a seamless, infinite loop with no replay mode, no empty state, and no manual intervention needed.

Points are awarded only on a song's first play (deduplicated via `point_events` table).

---

## Server Changes

### `audio-advance.ts` — When a song finishes
1. Check `point_events` for existing `song_played` entry for this song before awarding +10 points
2. Delete all rows from `votes` WHERE `song_id = ?` (resets vote count to 0)
3. Do NOT set `status = 'played'` — song stays `'active'`
4. Broadcast `queue:updated` so all clients see the re-ordered queue

### `internal.ts` — Remove replay endpoints
- Remove `POST /playlist/skip-replay` route entirely
- Remove `status = 'played'` fallback tier from `POST /playlist/today` query
- Remove `is_replay` field from playlist response

### `now-playing.ts` / `broadcast.ts`
- `getRankedSongs()` already filters `status = 'active'` — no change needed
- Auto-advance to next top-ranked song works as-is (all songs stay active)

---

## Shared Types

- Remove `is_replay` from `PlaylistResponse` type in `packages/shared/src/types.ts`
- Remove `'played'` from the `SongStatus` union type (keep `'active' | 'suspended' | 'blacklisted'`)

---

## UI Changes (`PlaylistQueueSection.tsx` and related)

- Remove "Replay Mode" banner/indicator
- Remove any replay confirm dialog
- Remove any "Played" badge or visual indicator on songs
- Remove skip-replay button/controls if present

---

## Acceptance Criteria

- [ ] When a song finishes, all its votes are deleted and it stays `active`
- [ ] The queue re-orders with the just-played song at the bottom (0 votes)
- [ ] +10 points awarded only if no prior `song_played` event exists for that song
- [ ] When all songs have 0 votes, the oldest song becomes rank #1 and auto-advances to it
- [ ] No "Replay Mode" banner appears in the UI
- [ ] `POST /playlist/today` never returns `is_replay: true`
- [ ] `POST /playlist/skip-replay` is removed (returns 404)
- [ ] `SongStatus` type no longer includes `'played'`
- [ ] TypeScript typechecks pass (`pnpm -r typecheck`)
- [ ] Lint passes (`pnpm -r lint`)
