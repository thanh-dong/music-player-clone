# Implementation Report: No-Preempt Playing Song

**Plan:** `.claude/plan/36-no-preempt-playing-song.md`
**Branch:** `feat/36-no-preempt-playing-song`
**Date:** 2026-03-04

---

## Tasks Completed

### Task 1: Write the failing test
- Added `import * as streamSession from "./stream-session.js"` to `now-playing.test.ts`
- Added new `describe("checkNowPlaying preemption guard")` block with one test: "does nothing when audio is already playing"
- Test mocks `streamSession.isAudioPlaying` to return `true`, seeds a song, sets a different `now_playing_id`, and verifies no broadcast, no poster, and no state change occur
- Verified the test failed before implementation (as expected)

### Task 2: Implement the guard
- Updated `now-playing.ts` import: `playAudio` → `isAudioPlaying, playAudio` from `stream-session.js`
- Added early-return guard as the first statement in `checkNowPlaying()`:
  ```typescript
  // Don't preempt a currently-playing song — wait for natural completion
  if (isAudioPlaying()) return;
  ```
- Verified the new test passes after implementation

---

## Test Results

| Suite | Before | After |
|-------|--------|-------|
| `now-playing.test.ts` | 5 pass, 0 fail | 6 pass, 0 fail |
| Full `lib/` suite | 55 pass, 6 fail | 56 pass, 6 fail |

The 6 pre-existing failures in `points.test.ts` and `broadcast.test.ts` are unrelated to this change (they existed before).

All type checks and lint checks pass with no errors.

---

## Files Modified

- `packages/server/src/lib/now-playing.ts` — added `isAudioPlaying` import + guard
- `packages/server/src/lib/now-playing.test.ts` — added `streamSession` import + preemption guard test

---

## Design Fidelity

No UI changes. This is a pure server-side behavior fix with no frontend components.

---

## Known Issues / Follow-up

None. The implementation matches the plan exactly. Admin skip/reset routes are unaffected because they call `stopAudio()` before `checkNowPlaying()`, so `isAudioPlaying()` returns `false` by the time the guard runs.
