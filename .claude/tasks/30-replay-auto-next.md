# Task 30 — Replay Mode Auto-Next

**Phase:** 4 — Polish
**Depends on:** 28 (auto-advance), 29 (replay-mode-ui)
**Blocks:** —

---

## Goal

When a video finishes playing in replay mode, automatically advance to the next song in vote order with continuous looping. Currently the video stops because `markSongPlayed` is a no-op for already-played songs, so the player never advances.

Additionally, if a new active song is added while in replay mode, the player should transition back to normal mode once the current replay song finishes (rather than waiting for the next poll cycle).

---

## Implementation (client-side only)

**File:** `packages/web/src/routes/_app/index.tsx`

### Video End Handler Logic

When a video ends in replay mode:

1. Invalidate & await refetch of `playlist-today` query to get fresh state
2. Check the fresh response: is it still `is_replay: true`?
   - **No (active songs exist):** Clear `replayOverride`, invalidate `now-playing` query — normal mode resumes automatically
   - **Yes (still replay):** Call existing `skipReplaySong` server function with current song ID → set `replayOverride` with the returned `NowPlaying`

### New Mutation

- `skipReplayMutation` using the existing `skipReplaySong` server function from `packages/web/src/lib/playlist.ts`
- On success: set `replayOverride` with the returned song

### Edge Cases

- **Last song wraps to first:** Server handles with `(currentIndex + 1) % rows.length`
- **Only one replay song:** Wraps to itself — replays the same song
- **New active song during replay:** Detected by refetching playlist before calling skip-replay; transitions to normal mode
- **skipReplaySong returns null:** No action, player stays on current state

---

## Server Routes

No server changes needed. Uses existing:
- `POST /internal/playlist/skip-replay` — returns next played song in vote order
- `skipReplaySong` server function in `packages/web/src/lib/playlist.ts`

---

## Acceptance Criteria

- [ ] Video automatically advances to next song in replay mode when current song ends
- [ ] Songs cycle continuously in vote order (last wraps to first)
- [ ] If a new active song is added during replay, player switches to normal mode after current replay song ends
- [ ] `replayOverride` is cleared when transitioning out of replay mode
- [ ] Normal mode auto-advance behavior is unchanged
