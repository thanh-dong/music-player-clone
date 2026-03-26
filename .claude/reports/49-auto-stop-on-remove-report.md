# Implementation Report: Auto-Stop Playing Song on Queue Removal

**Plan:** `.claude/plan/49-auto-stop-on-remove.md`
**Branch:** `feat/auto-stop-on-remove`
**Commit:** `171a945`

---

## Tasks Completed

### Task 1: Write the failing tests ✅
**File:** `packages/server/src/routes/internal/admin-playlist.test.ts` (created)

Two test cases added:
1. `stops audio and triggers auto-advance when removed song is now playing` — verifies `stopAudio` is called once, `setAppState("now_playing_id", "")` is called, and `checkNowPlaying` is called once.
2. `does NOT stop audio when removed song is not the now-playing song` — verifies `stopAudio` and `checkNowPlaying` are NOT called when a different song is currently playing.

**Deviations from plan:**
- Used the `AdminEnv` Hono sub-app pattern (same as `admin-binaries.test.ts`) rather than the main app + `x-internal-secret` header pattern. This is because `adminPlaylistRoutes` is a sub-app with its own mount.
- Route mount in test is `app.route("/admin", adminPlaylistRoutes)` (matching real app in `index.ts`) rather than `/admin/playlist`, since handlers are defined at `/playlist/remove-song` within the sub-app.
- Added `INSERT OR IGNORE INTO users` before inserting songs to satisfy the foreign key constraint.
- Used a module-level `appStateStore` object for the `slack-notify` mock to allow tests to mutate state between setup and assertion.

### Task 2: Implement the fix ✅
**File:** `packages/server/src/routes/internal/admin-playlist.ts` (modified)

Added three imports:
```typescript
import { checkNowPlaying } from "../../lib/now-playing.js";
import { getAppState, postToMusic, setAppState } from "../../lib/slack-notify.js";
import { stopAudio } from "../../lib/stream-session.js";
```

Inserted the now-playing check after the `UPDATE songs SET status = 'removed'` statement:
```typescript
const nowPlayingId = getAppState("now_playing_id");
if (nowPlayingId === String(data.song_id)) {
  stopAudio();
  setAppState("now_playing_id", "");
  void checkNowPlaying(postToMusic, { isAutoAdvance: true });
}
```

### Task 3: Typecheck, lint, commit ✅
- `pnpm --filter @music-player/server typecheck`: clean
- `pnpm --filter @music-player/web typecheck`: clean
- `pnpm lint`: 2 info-level suggestions (bracket vs dot notation in test file) — no errors
- `pnpm test:server`: 52 passed, 0 failed
- Committed: `feat: stop and auto-advance when now-playing song is removed from queue`

---

## Files Created or Modified

| File | Action |
|------|--------|
| `packages/server/src/routes/internal/admin-playlist.ts` | Modified — added 3 imports and the now-playing check block |
| `packages/server/src/routes/internal/admin-playlist.test.ts` | Created — 2 test cases for now-playing interaction |

---

## Design Fidelity Notes

No UI changes. Backend-only feature.

---

## Known Issues / Follow-up

- The `@music-player/shared` typecheck fails with a pre-existing `vitest` type declaration error — not introduced by this change.
- Lint reports 2 info-level suggestions (bracket notation) in the test file — cosmetic only, not blocking.
