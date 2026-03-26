# Auto-Stop Playing Song on Queue Removal — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** When an admin removes the currently playing song from the queue, immediately stop the audio stream and auto-advance to the next top-voted song.

**Architecture:** Add a check in the `/internal/admin/playlist/remove-song` handler — after marking the song as `removed`, compare its ID against `app_state("now_playing_id")`. On match: call `stopAudio()`, clear `now_playing_id`, then call `checkNowPlaying()` to start the next song.

**Tech Stack:** Hono, bun:sqlite, `stream-session.ts` (stopAudio), `now-playing.ts` (checkNowPlaying), `slack-notify.ts` (getAppState, setAppState, postToMusic)

---

### Task 1: Write the failing test

**Files:**
- Modify: `packages/server/src/routes/internal/admin-playlist.test.ts` (create if it doesn't exist)

**Step 1: Check if test file exists**

```bash
ls packages/server/src/routes/internal/
```

Look for `admin-playlist.test.ts`. If it doesn't exist, create it. If it does, append the new test cases.

**Step 2: Write the failing tests**

Add these two test cases to `packages/server/src/routes/internal/admin-playlist.test.ts`:

```typescript
import { describe, it, expect, beforeEach, mock } from "bun:test";

// Mock the modules that have side effects before importing the app
mock.module("../../lib/stream-session.js", () => ({
  stopAudio: mock(() => {}),
  isAudioPlaying: mock(() => false),
  isAudioProcessing: mock(() => false),
  playAudio: mock(async () => {}),
  pauseAudio: mock(() => null),
  resumeAudio: mock(async () => null),
  seekAudio: mock(async () => null),
  getActiveSourceUrl: mock(() => null),
  getCurrentStreamInfo: mock(() => null),
  getPausedStreamInfo: mock(() => null),
  consumePrefetchedAutoAdvanceSource: mock(() => undefined),
}));

mock.module("../../lib/now-playing.js", () => ({
  checkNowPlaying: mock(async () => {}),
}));

mock.module("../../lib/slack-notify.js", () => {
  const state: Record<string, string> = {};
  return {
    getAppState: mock((key: string) => state[key] ?? ""),
    setAppState: mock((key: string, value: string) => { state[key] = value; }),
    postToMusic: mock(async () => {}),
  };
});

mock.module("../../lib/broadcast.js", () => ({
  broadcastSongRemoved: mock(() => {}),
  broadcastQueueUpdated: mock(() => {}),
  broadcastNowPlayingChanged: mock(() => {}),
  getRankedSongs: mock(() => []),
}));

// Import AFTER mocks are set up
const { stopAudio } = await import("../../lib/stream-session.js");
const { checkNowPlaying } = await import("../../lib/now-playing.js");
const { getAppState, setAppState } = await import("../../lib/slack-notify.js");

// Helper to create a test app with an authenticated admin session
// (adjust based on how your test helpers work in this project)
```

> **Note:** Before writing the test body, read two files to understand the test setup pattern used in other server tests:
> - Any existing `*.test.ts` in `packages/server/src/routes/internal/`
> - `packages/server/src/lib/validate.ts` (to understand the `validateBody` helper)
>
> Match the test setup pattern exactly — how they create an `app`, set up `c.get("body")` middleware, and handle the `AdminEnv` context.

**Step 3: Add the two core test cases**

```typescript
describe("POST /internal/admin/playlist/remove-song — now-playing interaction", () => {
  it("stops audio and triggers auto-advance when removed song is now playing", async () => {
    // Arrange: seed a song in today's queue with status='active', known id
    // Set app_state now_playing_id to that song's id
    // (Use db.prepare directly or test helpers from your project)

    // Act: POST to /playlist/remove-song with that song_id

    // Assert:
    // 1. Response is { success: true }
    // 2. stopAudio was called once
    // 3. setAppState was called with ("now_playing_id", "")
    // 4. checkNowPlaying was called once with { isAutoAdvance: true }
  });

  it("does NOT stop audio when removed song is not the now-playing song", async () => {
    // Arrange: seed a song in today's queue with status='active'
    // Set app_state now_playing_id to a DIFFERENT song's id (e.g., "99999")

    // Act: POST to /playlist/remove-song with the first song_id

    // Assert:
    // 1. Response is { success: true }
    // 2. stopAudio was NOT called
    // 3. checkNowPlaying was NOT called
  });
});
```

**Step 4: Run tests to verify they fail**

```bash
pnpm test:server
```

Expected: FAIL — the handler currently doesn't call `stopAudio` or `checkNowPlaying`.

---

### Task 2: Implement the fix

**Files:**
- Modify: `packages/server/src/routes/internal/admin-playlist.ts`

**Step 1: Add missing imports**

At the top of `packages/server/src/routes/internal/admin-playlist.ts`, add these imports alongside existing ones:

```typescript
import { checkNowPlaying } from "../../lib/now-playing.js";
import { getAppState, postToMusic, setAppState } from "../../lib/slack-notify.js";
import { stopAudio } from "../../lib/stream-session.js";
```

> **Check first:** Some of these may already be imported (e.g., from `broadcast.js`). Only add what's missing.

**Step 2: Add the now-playing check in the remove handler**

In `packages/server/src/routes/internal/admin-playlist.ts`, locate the `remove-song` handler. After the `db.prepare(...UPDATE songs SET status = 'removed'...).run(data.song_id)` line and **before** the `broadcastSongRemoved` calls, insert:

```typescript
  // If the removed song is currently playing, stop it and advance to next
  const nowPlayingId = getAppState("now_playing_id");
  if (nowPlayingId === String(data.song_id)) {
    stopAudio();
    setAppState("now_playing_id", "");
    void checkNowPlaying(postToMusic, { isAutoAdvance: true });
  }
```

The complete handler body should look like:

```typescript
app.post("/playlist/remove-song", (c): Response => {
  const body = c.get("body");
  const [data, error] = validateBody(removeSongSchema, body, c);
  if (error) return error;

  const today = todayHCM();

  const row = db
    .prepare(`SELECT id, youtube_id FROM songs WHERE id = ?1 AND date = ?2 AND status = 'active'`)
    .get(data.song_id, today) as { id: number; youtube_id: string } | null;

  if (!row) {
    return c.json({ success: false, error: "Song not found in today's active queue" }, 404);
  }

  db.prepare(`UPDATE songs SET status = 'removed' WHERE id = ?1`).run(data.song_id);

  // If the removed song is currently playing, stop it and advance to next
  const nowPlayingId = getAppState("now_playing_id");
  if (nowPlayingId === String(data.song_id)) {
    stopAudio();
    setAppState("now_playing_id", "");
    void checkNowPlaying(postToMusic, { isAutoAdvance: true });
  }

  broadcastSongRemoved(String(data.song_id), "admin_removed");
  broadcastQueueUpdated(getRankedSongs());

  return c.json({ success: true });
});
```

**Step 3: Run tests to verify they pass**

```bash
pnpm test:server
```

Expected: PASS for both new test cases and all existing tests.

---

### Task 3: Type-check, lint, and commit

**Step 1: Type-check all packages**

```bash
pnpm -r typecheck
```

Expected: No errors.

**Step 2: Lint**

```bash
pnpm lint
```

If lint errors: run `pnpm lint:fix` to auto-fix, then re-run `pnpm lint` to confirm clean.

**Step 3: Commit**

```bash
git add packages/server/src/routes/internal/admin-playlist.ts packages/server/src/routes/internal/admin-playlist.test.ts
git commit -m "feat: stop and auto-advance when now-playing song is removed from queue"
```

---

## Verification Checklist

After all tasks complete, manually verify:

- [ ] Remove a non-playing song → playback continues unaffected
- [ ] Remove the currently playing song → audio stops, next top-voted song starts immediately
- [ ] Remove the currently playing song when queue is now empty → audio stops, silence (no crash)
- [ ] `pnpm -r typecheck` passes
- [ ] `pnpm lint` passes
- [ ] `pnpm test:server` passes
