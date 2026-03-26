# Fix Fallback Playlist Replay Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Allow admins to play songs from the fallback (yesterday's) playlist without silent failure.

**Architecture:** Remove the `AND s.date = <today>` constraint from two server-side queries —
the `play-song` lookup in `admin-playback.ts` and the `mark-played` lookup in `playlist.ts`.
Songs in the `songs` table carry their original date but are still valid rows; the date filter
was a safety guard for normal operation that incorrectly blocks legitimate fallback replays.

**Tech Stack:** Hono, bun:sqlite, bun:test

---

### Task 1: Fix `play-song` — remove date constraint, add failing test first

**Files:**
- Modify: `packages/server/src/routes/internal/admin-playback.ts:52,73,76`
- Create: `packages/server/src/routes/internal/admin-playback.test.ts`

---

**Step 1: Create the test file with a failing test**

The test seeds a song with yesterday's date (simulating a fallback song) and asserts the
`play-song` endpoint returns 200. With the current code it returns 404.

```typescript
// packages/server/src/routes/internal/admin-playback.test.ts
import { beforeEach, describe, expect, it, mock } from "bun:test";

mock.module("../../lib/stream-session.js", () => ({
  stopAudio: mock(() => {}),
  isAudioPlaying: mock(() => false),
  isAudioProcessing: mock(() => false),
  isPlaybackBlocked: mock(() => false),
  playAudio: mock(async () => {}),
  pauseAudio: mock(() => null),
  resumeAudio: mock(async () => null),
  seekAudio: mock(async () => null),
  getActiveSourceUrl: mock(() => null),
  getCurrentStreamInfo: mock(() => null),
  getPausedStreamInfo: mock(() => null),
}));

mock.module("../../lib/binary-manager.js", () => ({
  isPlaybackBlocked: mock(() => false),
}));

const appStateStore: Record<string, string> = {};
mock.module("../../lib/slack-notify.js", () => ({
  getAppState: mock((key: string) => appStateStore[key] ?? null),
  setAppState: mock((key: string, value: string) => {
    appStateStore[key] = value;
  }),
}));

mock.module("../../lib/broadcast.js", () => ({
  broadcastAudioFinished: mock(() => {}),
  broadcastAudioPaused: mock(() => {}),
  broadcastAudioSeeked: mock(() => {}),
  broadcastNowPlayingChanged: mock(() => {}),
  broadcastQueueUpdated: mock(() => {}),
  broadcastVoiceAnnouncement: mock(() => {}),
  getRankedSongs: mock(() => []),
}));

mock.module("../../lib/voice-bot.js", () => ({
  prepareAnnouncement: mock(async () => null),
}));

import { Hono } from "hono";
import type { AdminEnv } from "../../lib/middleware.js";
import { adminPlaybackRoutes } from "./admin-playback.js";

const { default: db } = await import("../../lib/db.js");

function createTestApp(): Hono<AdminEnv> {
  const app = new Hono<AdminEnv>();
  app.use("*", async (c, next) => {
    c.set("user", {
      slack_id: "U_ADMIN",
      display_name: "Admin",
      avatar_url: null,
      email: null,
      is_admin: true,
      avatar_style: null,
      avatar_seed: null,
    });
    c.set("body", await c.req.json().catch(() => ({})));
    await next();
  });
  app.route("/", adminPlaybackRoutes);
  return app;
}

function seedSongWithDate(date: string): number {
  db.prepare(`INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)`).run(
    "U_ADMIN",
    "Admin",
  );
  const youtubeId = `yt-${crypto.randomUUID().slice(0, 8)}`;
  const result = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date, status)
       VALUES (?1, ?2, ?3, ?4, ?5, 'active') RETURNING id`,
    )
    .get(`https://youtube.com/watch?v=${youtubeId}`, youtubeId, "Test Song", "U_ADMIN", date) as {
    id: number;
  };
  return result.id;
}

describe("POST /playlist/play-song", () => {
  let app: Hono<AdminEnv>;

  beforeEach(() => {
    app = createTestApp();
    // Reset app state store between tests
    for (const key of Object.keys(appStateStore)) {
      delete appStateStore[key];
    }
  });

  it("plays a song from today's playlist", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const songId = seedSongWithDate(today);

    const res = await app.request("/playlist/play-song", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: "sess-001", song_id: songId }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(songId);
  });

  it("plays a song from yesterday's fallback playlist (date constraint removed)", async () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().slice(0, 10);
    const songId = seedSongWithDate(yesterdayStr);

    const res = await app.request("/playlist/play-song", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: "sess-002", song_id: songId }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(songId);
  });

  it("returns 404 for a non-existent song id", async () => {
    const res = await app.request("/playlist/play-song", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: "sess-003", song_id: 999999 }),
    });

    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.success).toBe(false);
  });
});
```

**Step 2: Run test to confirm it fails**

```bash
pnpm test:server -- --testPathPattern=admin-playback
```

Expected: the "plays a song from yesterday's fallback playlist" test FAILs with status 404.

**Step 3: Apply the fix in `admin-playback.ts`**

Remove the `AND s.date = ?2` predicate and the unused `today` variable from `play-song`.

In `packages/server/src/routes/internal/admin-playback.ts`:

Remove line 52:
```typescript
  const today = todayHCM();
```

Change the query at line 73 from:
```typescript
       WHERE s.id = ?1 AND s.date = ?2 AND s.status IN ('active', 'played')
       GROUP BY s.id`,
    )
    .get(data.song_id, today) as NowPlayingRow | null;
```
To:
```typescript
       WHERE s.id = ?1 AND s.status IN ('active', 'played')
       GROUP BY s.id`,
    )
    .get(data.song_id) as NowPlayingRow | null;
```

Also remove the `todayHCM` import if it is no longer used anywhere in the file (check — it is
only used in `play-song`, so remove it from the import on line 28).

**Step 4: Run tests to confirm they pass**

```bash
pnpm test:server -- --testPathPattern=admin-playback
```

Expected: all three tests PASS.

**Step 5: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: no errors. If `todayHCM` import removal causes an unused-import lint warning, it
was already removed in the previous step — confirm it's gone.

**Step 6: Commit**

```bash
git add packages/server/src/routes/internal/admin-playback.ts \
        packages/server/src/routes/internal/admin-playback.test.ts
git commit -m "fix(server): allow admin to play fallback songs regardless of date"
```

---

### Task 2: Fix `mark-played` — remove date constraint, add failing test

**Files:**
- Modify: `packages/server/src/routes/internal/playlist.ts:155,158-159`
- Create: `packages/server/src/routes/internal/playlist.test.ts`

---

**Step 1: Create the test file with a failing test**

`mark-played` is called automatically when a song finishes streaming. If the song is from
yesterday, the date guard causes a silent 404 — points are never awarded and `played = 1`
is never set.

```typescript
// packages/server/src/routes/internal/playlist.test.ts
import { beforeEach, describe, expect, it, mock } from "bun:test";

mock.module("../../lib/stream-session.js", () => ({
  stopAudio: mock(() => {}),
}));

mock.module("../../lib/now-playing.js", () => ({
  checkNowPlaying: mock(async () => {}),
}));

mock.module("../../lib/broadcast.js", () => ({
  broadcastQueueUpdated: mock(() => {}),
  getRankedSongs: mock(() => []),
}));

mock.module("../../lib/points.js", () => ({
  awardPoints: mock(() => {}),
}));

import { Hono } from "hono";
import type { AdminEnv } from "../../lib/middleware.js";
import { playlistRoutes } from "./playlist.js";

const { default: db } = await import("../../lib/db.js");
const { awardPoints } = await import("../../lib/points.js");

function createTestApp(): Hono<AdminEnv> {
  const app = new Hono<AdminEnv>();
  app.use("*", async (c, next) => {
    c.set("user", {
      slack_id: "U_ADMIN",
      display_name: "Admin",
      avatar_url: null,
      email: null,
      is_admin: true,
      avatar_style: null,
      avatar_seed: null,
    });
    await next();
  });
  app.route("/", playlistRoutes);
  return app;
}

function seedSongWithDate(date: string): number {
  db.prepare(`INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)`).run(
    "U_ADMIN",
    "Admin",
  );
  const youtubeId = `yt-${crypto.randomUUID().slice(0, 8)}`;
  const result = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date, status)
       VALUES (?1, ?2, ?3, ?4, ?5, 'active') RETURNING id`,
    )
    .get(`https://youtube.com/watch?v=${youtubeId}`, youtubeId, "Test Song", "U_ADMIN", date) as {
    id: number;
  };
  return result.id;
}

describe("POST /mark-played", () => {
  let app: Hono<AdminEnv>;

  beforeEach(() => {
    app = createTestApp();
  });

  it("marks a today song as played and awards points", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const songId = seedSongWithDate(today);

    const res = await app.request("/mark-played", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);

    const row = db.prepare("SELECT played FROM songs WHERE id = ?1").get(songId) as {
      played: number;
    };
    expect(row.played).toBe(1);
    expect(awardPoints).toHaveBeenCalled();
  });

  it("marks a yesterday fallback song as played and awards points (date constraint removed)", async () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().slice(0, 10);
    const songId = seedSongWithDate(yesterdayStr);

    const res = await app.request("/mark-played", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);

    const row = db.prepare("SELECT played FROM songs WHERE id = ?1").get(songId) as {
      played: number;
    };
    expect(row.played).toBe(1);
    expect(awardPoints).toHaveBeenCalled();
  });

  it("returns 404 for a non-existent song id", async () => {
    const res = await app.request("/mark-played", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: 999999 }),
    });

    expect(res.status).toBe(404);
  });

  it("is idempotent — does not award points twice for the same song", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const songId = seedSongWithDate(today);

    // First call
    await app.request("/mark-played", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId }),
    });

    (awardPoints as ReturnType<typeof mock>).mockClear();

    // Second call — should NOT award points again
    const res = await app.request("/mark-played", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId }),
    });

    expect(res.status).toBe(200);
    expect(awardPoints).not.toHaveBeenCalled();
  });
});
```

**Step 2: Run test to confirm it fails**

```bash
pnpm test:server -- --testPathPattern=playlist.test
```

Expected: the "marks a yesterday fallback song as played" test FAILs with status 404.

**Step 3: Apply the fix in `playlist.ts`**

Remove the `AND date = ?2` predicate and the `today` variable from `mark-played`.

In `packages/server/src/routes/internal/playlist.ts`, in the `mark-played` handler:

Remove line 155:
```typescript
  const today = todayHCM();
```

Change the query at lines 157–159 from:
```typescript
  const song = db
    .prepare(`SELECT id, added_by, date, status FROM songs WHERE id = ?1 AND date = ?2`)
    .get(data.song_id, today) as SongRow | null;
```
To:
```typescript
  const song = db
    .prepare(`SELECT id, added_by, date, status FROM songs WHERE id = ?1`)
    .get(data.song_id) as SongRow | null;
```

Also check whether `todayHCM` is still used elsewhere in `playlist.ts` (it is used in the
`/today` handler at line 26 and in `report-unplayable` at line 200) — do **not** remove the
import.

**Step 4: Run tests to confirm they pass**

```bash
pnpm test:server -- --testPathPattern=playlist.test
```

Expected: all four tests PASS.

**Step 5: Run full test suite to check for regressions**

```bash
pnpm test:server
```

Expected: all tests pass.

**Step 6: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: no errors.

**Step 7: Commit**

```bash
git add packages/server/src/routes/internal/playlist.ts \
        packages/server/src/routes/internal/playlist.test.ts
git commit -m "fix(server): allow mark-played for fallback songs regardless of date"
```
