# No-Preempt Playing Song Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Prevent a higher-voted song from interrupting the currently-playing song — the current song must finish naturally before the next top-ranked song starts.

**Architecture:** Add a single `isAudioPlaying()` guard at the top of `checkNowPlaying()` in `packages/server/src/lib/now-playing.ts`. When audio is streaming, the function returns immediately without changing state or starting new audio. Admin skip routes are unaffected because they call `stopAudio()` before `checkNowPlaying()`, so `isAudioPlaying()` returns `false` by then.

**Tech Stack:** Bun, bun:test, TypeScript, `stream-session.ts` (existing `isAudioPlaying()` helper)

---

### Task 1: Write the failing test

**Files:**
- Modify: `packages/server/src/lib/now-playing.test.ts`

The existing test file uses `bun:test` with `jest` compatibility. We need to add a test that mocks `isAudioPlaying` as returning `true` and verifies that `checkNowPlaying` does nothing — no broadcast, no state change, no `playAudio`.

**Step 1: Add mock import for stream-session at top of the test file**

The test file currently imports from `broadcast.js`, `db.js`, `now-playing.js`, and `slack-notify.js`. We need to mock `stream-session.js` to control `isAudioPlaying`.

Open `packages/server/src/lib/now-playing.test.ts` and add a new `describe` block at the end of the file:

```typescript
import * as streamSession from "./stream-session.js";

// Add inside the file, as a new describe block at the bottom:

describe("checkNowPlaying preemption guard", () => {
  const today = new Date().toISOString().slice(0, 10);

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("does nothing when audio is already playing", async () => {
    // Arrange: seed a song so ranked list is non-empty
    const userId = `U-np-guard-${crypto.randomUUID()}`;
    db.prepare("INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)").run(
      userId,
      "Guard Test User",
    );
    db.prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, thumbnail_url, added_by, date)
       VALUES (?1, ?2, ?3, NULL, ?4, ?5)`,
    ).run(
      `https://youtube.com/watch?v=${crypto.randomUUID().slice(0, 11)}`,
      crypto.randomUUID().slice(0, 11),
      "Guard Test Song",
      userId,
      today,
    );

    // Force now_playing_id to something different so checkNowPlaying would
    // normally preempt — but it should not because audio is playing
    setAppState("now_playing_id", "99998");

    // Mock isAudioPlaying to return true (audio is currently streaming)
    jest.spyOn(streamSession, "isAudioPlaying").mockReturnValue(true);

    const broadcastSpy = jest.spyOn(broadcast, "broadcastNowPlayingChanged");
    let posterCalled = false;

    await checkNowPlaying(async (_text) => {
      posterCalled = true;
    });

    // Nothing should have happened
    expect(broadcastSpy).not.toHaveBeenCalled();
    expect(posterCalled).toBe(false);
    // now_playing_id must remain unchanged
    expect(getAppState("now_playing_id")).toBe("99998");
  });
});
```

**Step 2: Run the test to verify it fails**

```bash
bun test packages/server/src/lib/now-playing.test.ts
```

Expected: the new test fails — `checkNowPlaying` currently ignores `isAudioPlaying` so the broadcast spy WILL be called (test expects it not to be called).

---

### Task 2: Implement the guard

**Files:**
- Modify: `packages/server/src/lib/now-playing.ts`

**Step 1: Add `isAudioPlaying` to the import from `stream-session.js`**

Current import (line 4):
```typescript
import { playAudio } from "./stream-session.js";
```

Change to:
```typescript
import { isAudioPlaying, playAudio } from "./stream-session.js";
```

**Step 2: Add the early-return guard as the first thing inside `checkNowPlaying`**

Current function body starts with:
```typescript
  const ranked = getRankedSongs();
  if (ranked.length === 0) return;
```

Insert one line above it:
```typescript
  // Don't preempt a currently-playing song — wait for natural completion
  if (isAudioPlaying()) return;
```

Final function should look like:

```typescript
export async function checkNowPlaying(
  poster: (text: string) => Promise<void> = postToMusic,
): Promise<void> {
  // Don't preempt a currently-playing song — wait for natural completion
  if (isAudioPlaying()) return;

  const ranked = getRankedSongs();
  if (ranked.length === 0) return;

  const top = ranked[0];
  const previousId = getAppState("now_playing_id");

  if (String(top.id) === previousId) return;

  setAppState("now_playing_id", String(top.id));

  const nameRow = db
    .prepare("SELECT display_name FROM users WHERE slack_id = ?1")
    .get(top.added_by) as { display_name: string } | null;
  const displayName = nameRow?.display_name ?? top.added_by;
  const text = `🎵 Now Playing: *${top.title}* — added by @${displayName}`;
  await poster(text);
  broadcastNowPlayingChanged(top);

  // Start streaming audio for the new now-playing song
  const durationRow = db
    .prepare("SELECT duration_seconds FROM songs WHERE id = ?1")
    .get(top.id) as { duration_seconds: number | null } | null;
  void playAudio(
    top.youtube_id,
    top.title,
    top.thumbnail_url,
    durationRow?.duration_seconds ?? null,
  );
}
```

**Step 3: Run the new test to verify it passes**

```bash
bun test packages/server/src/lib/now-playing.test.ts
```

Expected: All tests pass, including the new preemption guard test.

**Step 4: Run the full server test suite**

```bash
bun test packages/server/src
```

Expected: All existing tests still pass. No regressions.

**Step 5: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors.

**Step 6: Commit**

```bash
git add packages/server/src/lib/now-playing.ts packages/server/src/lib/now-playing.test.ts
git commit -m "feat: skip preemption in checkNowPlaying when audio is already playing"
```

---

## Verification Checklist

After implementation, confirm manually (or via tests):

- [ ] Voting a song to #1 while another song plays → no interruption, audio continues
- [ ] Adding a new song while another song plays → no interruption, audio continues
- [ ] Admin skip (`POST /queue/skip`) → stops current song, new #1 starts immediately
- [ ] Admin reset (`POST /queue/reset`) → stops current song, new #1 starts immediately
- [ ] Song ends naturally → `handleAudioFinished()` calls `checkNowPlaying()` → new #1 starts
- [ ] All server tests pass: `bun test packages/server/src`
- [ ] No type errors: `pnpm -r typecheck`
- [ ] No lint errors: `pnpm lint`
