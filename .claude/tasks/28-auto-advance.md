# Task 28 — Auto-Advance on Video End

**Phase:** UI Enhancement
**Depends on:** 26 (youtube-video-player), 12 (points-system)
**Blocks:** —

---

## Goal

When the YouTube player fires the video-ended event, the current song is marked as `played`, +10 points are awarded to the submitter, and the queue automatically advances to the next top-ranked active song. When today's active queue is exhausted, the player cycles through today's `played` songs ordered by vote count descending (no additional points awarded on replay).

---

## Server Routes

### `POST /internal/playlist/mark-played`

- **Input:** `{ song_id: number }`
- Validates song exists and belongs to today
- **Idempotent:** if `status` is already `'played'`, return `{ success: true }` without re-awarding points
- Sets `songs.status = 'played'`
- Awards +10 points to `song.added_by` with reason `'song_played'` and `ref_id = song_id`
- Calls `checkNowPlaying()` and `broadcastQueueUpdated()`
- Returns `{ success: true }`

### `POST /internal/playlist/now-playing` (updated)

- Primary query (unchanged): today's `active` songs, top by vote count DESC, `created_at` ASC tiebreak — `LIMIT 1`
- **New fallback:** if no active songs today, query today's `played` songs with same ranking (vote count DESC, `created_at` ASC) — `LIMIT 1`
- Returns the same `NowPlaying` shape in both cases
- Returns `{ success: true, data: null }` only if no songs at all today

---

## Client Changes

### `packages/web/src/components/YoutubePlayer.tsx`

- Add `onEnded?: () => void` to `YoutubePlayerProps`
- Wire to `<YouTube onEnd={onEnded} />`

### `packages/web/src/lib/playlist.ts`

- Add `markSongPlayed` server function:
  - Input: `{ song_id: number }`
  - Calls `POST /internal/playlist/mark-played` via `forwardToServer`

### `packages/web/src/routes/_app/index.tsx`

- Add `markPlayedMutation` using `useMutation`:
  - `mutationFn: (songId: number) => markSongPlayed({ data: { song_id: songId } })`
  - `onSuccess`: invalidate `["now-playing"]` and `["playlist-today"]`
- Pass `onEnded={() => markPlayedMutation.mutate(song.id)}` to `<YoutubePlayer>`

---

## Acceptance Criteria

- [ ] When a video ends, `POST /internal/playlist/mark-played` is called with the current song's id
- [ ] The played song's `status` is set to `'played'` in the DB
- [ ] +10 points are awarded to the submitter with reason `'song_played'`
- [ ] Calling `mark-played` on an already-played song is a no-op (idempotent, no double award)
- [ ] After marking played, the client invalidates `now-playing` and `playlist-today` queries
- [ ] The next top-ranked active song loads in the player automatically
- [ ] When today's active queue is empty, `now-playing` returns the top-voted played song from today
- [ ] Played songs cycle (player replays them) without re-awarding points
- [ ] If no songs exist today at all, `now-playing` returns `null` (empty state)
- [ ] `pnpm -r typecheck` passes
- [ ] `pnpm lint` passes
