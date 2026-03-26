# Task 30 — Replay Auto-Next: Implementation Report

**Plan:** `.claude/plan/30-replay-auto-next.md`
**Task spec:** `.claude/tasks/30-replay-auto-next.md`
**Branch:** `feat/30-replay-auto-next`
**Commit:** `cb8e767` — feat: auto-advance to next song in replay mode

---

## Tasks Completed

### Task 1: Add `skipReplaySong` import and new mutation
- Added `skipReplaySong` to the import from `../../lib/playlist.js`
- Added `skipReplayMutation` using `useMutation` — calls `skipReplaySong` server function, updates `replayOverride` state on success, invalidates playlist query

### Task 2: Wire up video end handler with replay skip logic
- Added `useCallback` to React import
- Created `handleVideoEnded` async callback that:
  - In normal mode: delegates to `markPlayedMutation.mutate()` (unchanged behavior)
  - In replay mode: refetches playlist via `queryClient.fetchQuery()` to check fresh `is_replay` state
    - If no longer replay: clears `replayOverride`, invalidates `now-playing` — transitions to normal mode
    - If still replay: calls `skipReplayMutation.mutate()` to advance to next song
- Updated `onMarkPlayed` prop on `NowPlayingPanel` to use `handleVideoEnded`

### Task 3: Type-check and lint
- `pnpm -r typecheck` — passed (all 3 packages)
- `pnpm lint` — passed after fixing one Biome formatting issue (line wrapping on `mutationFn`)

---

## Files Modified

| File | Changes |
|------|---------|
| `packages/web/src/routes/_app/index.tsx` | +40 / -2 lines — added import, mutation, callback, updated prop |

---

## Deviations from Plan

None. Implementation follows the plan exactly.

---

## Acceptance Criteria Status

| Criteria | Status |
|----------|--------|
| Video automatically advances to next song in replay mode | Implemented |
| Songs cycle continuously in vote order (last wraps to first) | Implemented (server handles wrap logic) |
| New active song during replay triggers normal mode transition | Implemented (playlist refetch check) |
| `replayOverride` cleared when transitioning out of replay | Implemented |
| Normal mode auto-advance unchanged | Implemented (early return in handler) |

---

## Known Issues / Follow-up

- **Manual testing required** (Task 3 from plan) — replay auto-next, wrap-around, and replay-to-normal transition need manual verification in the browser
- No server changes were needed — existing `skipReplaySong` server function and `/internal/playlist/skip-replay` route handle all backend logic
