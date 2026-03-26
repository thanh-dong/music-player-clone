# Continuous Queue Loop Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Replace the played/replay status model with a continuous looping queue — when a song finishes, delete its votes (resetting count to 0) so it sinks to the bottom and stays `active` so users can re-vote it.

**Architecture:** The server's `handleAudioFinished()` in `audio-advance.ts` is the single entry point for when a song ends. Instead of setting `status = 'played'`, it will delete all votes for the song (resetting vote_count to 0) and keep the song `active`. Points are deduplicated by checking `point_events` for a prior `song_played` entry. All replay-related server routes, shared types, and UI elements are removed.

**Tech Stack:** Bun + Hono (server), bun:sqlite (DB), React 19 + TanStack Query (web), TypeScript ESM monorepo.

---

### Task 1: Update `audio-advance.ts` — reset votes instead of marking played

**Files:**
- Modify: `packages/server/src/lib/audio-advance.ts`
- Modify (tests): `packages/server/src/lib/audio-advance.test.ts` ← create new test file

**Step 1: Write the failing tests**

Create `packages/server/src/lib/audio-advance.test.ts`:

```typescript
import { beforeEach, describe, expect, it, mock } from "bun:test";

// Mock dependencies before importing the module under test
mock.module("../lib/broadcast.js", () => ({
  broadcastQueueUpdated: mock(() => {}),
  getRankedSongs: mock(() => []),
}));
mock.module("../lib/now-playing.js", () => ({
  checkNowPlaying: mock(async () => {}),
}));
mock.module("../lib/points.js", () => ({
  awardPoints: mock(() => {}),
}));

const { default: db } = await import("../lib/db.js");
const { handleAudioFinished } = await import("../lib/audio-advance.js");
const { awardPoints } = await import("../lib/points.js");

function seedUser(slackId: string): void {
  db.prepare(`INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)`).run(
    slackId,
    "Test User",
  );
}

async function seedSong(addedBy: string, voteCount = 0): Promise<number> {
  const { todayHCM } = await import("../lib/time.js");
  const youtubeId = `yt-${crypto.randomUUID().slice(0, 8)}`;
  const result = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date, status)
       VALUES (?1, ?2, ?3, ?4, ?5, 'active') RETURNING id`,
    )
    .get(
      `https://youtube.com/watch?v=${youtubeId}`,
      youtubeId,
      `Song ${youtubeId}`,
      addedBy,
      todayHCM(),
    ) as { id: number };

  for (let i = 0; i < voteCount; i++) {
    const voterId = `voter-${crypto.randomUUID()}`;
    db.prepare(`INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)`).run(
      voterId,
      "Voter",
    );
    db.prepare(`INSERT OR IGNORE INTO votes (song_id, user_id) VALUES (?1, ?2)`).run(
      result.id,
      voterId,
    );
  }

  return result.id;
}

function getVoteCount(songId: number): number {
  const row = db
    .prepare(`SELECT COUNT(*) AS count FROM votes WHERE song_id = ?1`)
    .get(songId) as { count: number };
  return row.count;
}

function getSongStatus(songId: number): string {
  const row = db.prepare(`SELECT status FROM songs WHERE id = ?1`).get(songId) as {
    status: string;
  } | null;
  return row?.status ?? "";
}

describe("handleAudioFinished — continuous loop", () => {
  let userId: string;

  beforeEach(async () => {
    userId = `AF-${crypto.randomUUID()}`;
    seedUser(userId);
    const { todayHCM } = await import("../lib/time.js");
    db.prepare(`DELETE FROM point_events WHERE ref_id IN (SELECT id::text FROM songs WHERE date = ?1)`).run(todayHCM());
    db.prepare(`DELETE FROM votes WHERE song_id IN (SELECT id FROM songs WHERE date = ?1)`).run(todayHCM());
    db.prepare(`DELETE FROM songs WHERE date = ?1`).run(todayHCM());
    (awardPoints as ReturnType<typeof mock>).mockClear();
  });

  it("keeps the finished song as 'active' (does not set 'played')", async () => {
    const songId = await seedSong(userId, 2);

    await handleAudioFinished();

    expect(getSongStatus(songId)).toBe("active");
  });

  it("deletes all votes for the finished song (resets vote_count to 0)", async () => {
    const songId = await seedSong(userId, 3);
    expect(getVoteCount(songId)).toBe(3);

    await handleAudioFinished();

    expect(getVoteCount(songId)).toBe(0);
  });

  it("awards +10 points on first play", async () => {
    await seedSong(userId, 1);

    await handleAudioFinished();

    expect(awardPoints).toHaveBeenCalledWith(
      userId,
      expect.any(Number),
      "song_played",
      expect.any(String),
    );
  });

  it("does NOT award points if song_played event already exists for this song", async () => {
    const songId = await seedSong(userId, 1);
    // Simulate prior play by inserting a point_event
    db.prepare(
      `INSERT INTO point_events (user_id, delta, reason, ref_id) VALUES (?1, 10, 'song_played', ?2)`,
    ).run(userId, String(songId));

    await handleAudioFinished();

    expect(awardPoints).not.toHaveBeenCalled();
  });

  it("does nothing if no active songs exist", async () => {
    // No songs seeded
    await expect(handleAudioFinished()).resolves.toBeUndefined();
    expect(awardPoints).not.toHaveBeenCalled();
  });
});
```

**Step 2: Run tests to verify they fail**

```bash
bun test packages/server/src/lib/audio-advance.test.ts
```

Expected: FAIL — tests checking vote deletion and "no played status" will fail since current code sets `status = 'played'`.

**Step 3: Update `audio-advance.ts`**

Replace the entire file content:

```typescript
import { POINTS_SONG_PLAYED } from "@music-player/shared";
import { broadcastQueueUpdated, getRankedSongs } from "./broadcast.js";
import db from "./db.js";
import { checkNowPlaying } from "./now-playing.js";
import { awardPoints } from "./points.js";
import { todayHCM } from "./time.js";

/**
 * Called by stream-session when audio finishes playing.
 * Resets the song's votes to 0 (sinks it to the bottom of the active queue)
 * and triggers auto-advance to the next top-ranked song.
 * Points are awarded only on the first play (deduplicated via point_events).
 */
export async function handleAudioFinished(): Promise<void> {
  const today = todayHCM();

  // Find current now-playing song (top active by votes then creation time)
  type SongRow = { id: number; added_by: string };
  const song = db
    .prepare(
      `SELECT s.id, s.added_by
       FROM songs s
       LEFT JOIN votes v ON v.song_id = s.id
       WHERE s.date = ?1 AND s.status = 'active'
       GROUP BY s.id
       ORDER BY COUNT(DISTINCT v.user_id) DESC, s.created_at ASC
       LIMIT 1`,
    )
    .get(today) as SongRow | null;

  if (!song) {
    return;
  }

  // Award points only if this song hasn't been played before
  type PointEventRow = { count: number };
  const priorPlay = db
    .prepare(
      `SELECT COUNT(*) AS count FROM point_events
       WHERE ref_id = ?1 AND reason = 'song_played'`,
    )
    .get(String(song.id)) as PointEventRow;

  if (priorPlay.count === 0) {
    awardPoints(song.added_by, POINTS_SONG_PLAYED, "song_played", String(song.id));
  }

  // Reset votes — sinks song to the bottom (stays 'active' so users can re-vote)
  db.prepare("DELETE FROM votes WHERE song_id = ?1").run(song.id);

  // Broadcast updated queue and trigger next song
  const ranked = getRankedSongs();
  broadcastQueueUpdated(ranked);
  await checkNowPlaying();
}
```

**Step 4: Run tests to verify they pass**

```bash
bun test packages/server/src/lib/audio-advance.test.ts
```

Expected: All tests PASS.

**Step 5: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors. (Some type errors may appear for `is_replay` — those are fixed in Task 2.)

**Step 6: Commit**

```bash
git add packages/server/src/lib/audio-advance.ts packages/server/src/lib/audio-advance.test.ts
git commit -m "feat: reset votes on song finish instead of marking played"
```

---

### Task 2: Remove `is_replay` from shared types and `SongStatus`

**Files:**
- Modify: `packages/shared/src/types.ts`

**Context:** `PlaylistResponse` has `is_replay: boolean`. `Song.status` is typed as `string` (not a union), so no union to change there. `DashboardStats` has `replay_count: number` — this stays for now as it will return 0 always; we remove the `played` status query in Task 3.

**Step 1: Remove `is_replay` from `PlaylistResponse`**

In `packages/shared/src/types.ts`, find the `PlaylistResponse` interface (line ~135):

```typescript
// Before
export interface PlaylistResponse {
  songs: PlaylistSong[];
  is_fallback: boolean;
  fallback_date: string | null;
  is_replay: boolean;
}

// After
export interface PlaylistResponse {
  songs: PlaylistSong[];
  is_fallback: boolean;
  fallback_date: string | null;
}
```

**Step 2: Type-check to see all callsites that need updating**

```bash
pnpm -r typecheck 2>&1 | head -50
```

Expected: Errors in `internal.ts` (setting `is_replay`), `PlaylistQueueSection.tsx` (reading `data.is_replay`), etc. These are fixed in subsequent tasks.

**Step 3: Commit**

```bash
git add packages/shared/src/types.ts
git commit -m "feat: remove is_replay from PlaylistResponse type"
```

---

### Task 3: Remove replay routes and query from `internal.ts`

**Files:**
- Modify: `packages/server/src/routes/internal.ts`
- Delete: `packages/server/src/routes/internal.playlist-replay.test.ts`
- Modify: `packages/server/src/routes/internal.mark-played.test.ts`

**Step 1: Update existing test file `internal.mark-played.test.ts`**

The `mark-played` endpoint behavior changes: it no longer sets `status = 'played'`, it deletes votes. Update the test:

```typescript
// packages/server/src/routes/internal.mark-played.test.ts
import { beforeEach, describe, expect, it } from "bun:test";

const { default: app } = await import("../index.js");
const { default: db } = await import("../lib/db.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

async function createSession(slackId: string, displayName: string): Promise<string> {
  db.prepare(`INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)`).run(
    slackId,
    displayName,
  );
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
  db.prepare(`INSERT INTO sessions (id, user_id, expires_at) VALUES (?1, ?2, ?3)`).run(
    sessionId,
    slackId,
    expiresAt,
  );
  return sessionId;
}

async function seedSong(addedBy: string, voteCount = 0): Promise<number> {
  const { todayHCM } = await import("../lib/time.js");
  const youtubeId = `yt-${crypto.randomUUID().slice(0, 8)}`;
  const result = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date, status)
       VALUES (?1, ?2, ?3, ?4, ?5, 'active') RETURNING id`,
    )
    .get(
      `https://youtube.com/watch?v=${youtubeId}`,
      youtubeId,
      "Test Song",
      addedBy,
      todayHCM(),
      "active",
    ) as { id: number };

  for (let i = 0; i < voteCount; i++) {
    const voterId = `voter-${crypto.randomUUID()}`;
    db.prepare(`INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)`).run(
      voterId,
      "Voter",
    );
    db.prepare(`INSERT OR IGNORE INTO votes (song_id, user_id) VALUES (?1, ?2)`).run(
      result.id,
      voterId,
    );
  }

  return result.id;
}

function getUserPoints(slackId: string): number {
  const row = db.prepare(`SELECT points FROM users WHERE slack_id = ?1`).get(slackId) as {
    points: number;
  } | null;
  return row?.points ?? 0;
}

function getSongStatus(songId: number): string {
  const row = db.prepare(`SELECT status FROM songs WHERE id = ?1`).get(songId) as {
    status: string;
  } | null;
  return row?.status ?? "";
}

function getVoteCount(songId: number): number {
  const row = db
    .prepare(`SELECT COUNT(*) AS count FROM votes WHERE song_id = ?1`)
    .get(songId) as { count: number };
  return row.count;
}

function post(path: string, body: unknown) {
  return app.fetch(
    new Request(`http://localhost/internal${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-secret": SECRET,
      },
      body: JSON.stringify(body),
    }),
  );
}

describe("POST /internal/playlist/mark-played", () => {
  let userId: string;

  beforeEach(async () => {
    userId = `MP-${crypto.randomUUID()}`;
    await createSession(userId, "Test User");
  });

  it("keeps the song 'active' after mark-played", async () => {
    const songId = await seedSong(userId, 2);

    const res = await post("/playlist/mark-played", { song_id: songId });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(true);
    expect(getSongStatus(songId)).toBe("active");
  });

  it("deletes votes for the song (resets vote_count to 0)", async () => {
    const songId = await seedSong(userId, 3);
    expect(getVoteCount(songId)).toBe(3);

    await post("/playlist/mark-played", { song_id: songId });

    expect(getVoteCount(songId)).toBe(0);
  });

  it("awards +10 points to the song submitter on first play", async () => {
    const songId = await seedSong(userId, 1);
    const before = getUserPoints(userId);

    await post("/playlist/mark-played", { song_id: songId });

    expect(getUserPoints(userId) - before).toBe(10);
  });

  it("is idempotent — calling twice does not double-award points", async () => {
    const songId = await seedSong(userId, 1);
    await post("/playlist/mark-played", { song_id: songId });
    const pointsAfterFirst = getUserPoints(userId);

    const res = await post("/playlist/mark-played", { song_id: songId });

    expect(res.status).toBe(200);
    expect(getUserPoints(userId)).toBe(pointsAfterFirst);
  });

  it("returns 404 when song does not exist", async () => {
    const res = await post("/playlist/mark-played", { song_id: 999999 });

    expect(res.status).toBe(404);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(false);
  });

  it("returns 400 when song_id is missing", async () => {
    const res = await post("/playlist/mark-played", {});

    expect(res.status).toBe(400);
  });
});
```

**Step 2: Run old mark-played tests to confirm current state**

```bash
bun test packages/server/src/routes/internal.mark-played.test.ts
```

Expected: Some tests FAIL (e.g., "keeps the song 'active'" will fail since code still sets `'played'`).

**Step 3: Remove the replay test file**

```bash
rm packages/server/src/routes/internal.playlist-replay.test.ts
```

**Step 4: Update `internal.ts` — mark-played endpoint**

Find `app.post("/playlist/mark-played", ...)` (around line 1517) and replace the handler body.

Old handler logic:
- Checks `song.status === "played"` for idempotency
- Sets `status = 'played'`
- Awards points unconditionally

New handler logic:
- Checks `point_events` for deduplication
- Deletes votes instead of setting status
- Song stays `active`

Replace the entire `mark-played` handler:

```typescript
app.post("/playlist/mark-played", async (c): Promise<Response> => {
  const [data, error] = await validate(markPlayedSchema, c);
  if (error) return error;

  type SongRow = { id: number; added_by: string; date: string; status: string };
  const today = todayHCM();

  const song = db
    .prepare(`SELECT id, added_by, date, status FROM songs WHERE id = ?1 AND date = ?2`)
    .get(data.song_id, today) as SongRow | null;

  if (!song) {
    return c.json({ success: false, error: "Song not found" }, 404);
  }

  // Idempotent: check if already played before (via point_events)
  type PointEventRow = { count: number };
  const priorPlay = db
    .prepare(
      `SELECT COUNT(*) AS count FROM point_events WHERE ref_id = ?1 AND reason = 'song_played'`,
    )
    .get(String(data.song_id)) as PointEventRow;

  if (priorPlay.count === 0) {
    awardPoints(song.added_by, POINTS_SONG_PLAYED, "song_played", String(data.song_id));
  }

  // Reset votes — song sinks to the bottom, stays active for re-voting
  db.prepare("DELETE FROM votes WHERE song_id = ?1").run(data.song_id);

  const ranked = getRankedSongs();
  broadcastQueueUpdated(ranked);

  // Stop current audio stream before advancing
  stopAudio();

  await checkNowPlaying();

  return c.json({ success: true });
});
```

**Step 5: Remove the replay fallback tier from `POST /playlist/today`**

In `internal.ts`, find the section starting at `// Replay fallback: today's played songs in vote order` (around line 1351).

Remove this entire block (from the comment through the `return c.json(...)` call for replayResponse):

```typescript
  // Replay fallback: today's played songs in vote order
  const replayRows = db
    .prepare(
      `SELECT
         s.id, s.youtube_id, s.title, s.thumbnail_url,
         s.added_by,
         u.display_name AS added_by_name,
         COUNT(DISTINCT v.user_id) AS vote_count,
         s.created_at,
         s.duration_seconds,
         MAX(CASE WHEN f.user_id = ?1 THEN 1 ELSE 0 END) AS user_flagged,
         MAX(CASE WHEN v.user_id = ?1 THEN 1 ELSE 0 END) AS user_voted
       FROM songs s
       LEFT JOIN votes v ON v.song_id = s.id
       LEFT JOIN flags f ON f.song_id = s.id
       JOIN users u ON u.slack_id = s.added_by
       WHERE s.date = ?2 AND s.status = 'played'
       GROUP BY s.id
       ORDER BY vote_count DESC, s.created_at ASC`,
    )
    .all(userId, today) as Omit<PlaylistRow, "is_skipped">[];

  if (replayRows.length > 0) {
    const replaySongs: PlaylistSong[] = replayRows.map((row, index) => ({
      ...row,
      rank: index + 1,
      user_flagged: row.user_flagged === 1,
      user_voted: row.user_voted === 1,
    }));
    const replayResponse: PlaylistResponse = {
      songs: replaySongs,
      is_fallback: false,
      fallback_date: null,
      is_replay: true,
    };
    return c.json({ success: true, data: replayResponse });
  }
```

Also remove `is_replay: false` from all remaining `PlaylistResponse` object literals in `POST /playlist/today`:
- The active songs response (line ~1342): remove `is_replay: false`
- The history fallback response (line ~1406): remove `is_replay: false`
- The empty response (line ~1415): remove `is_replay: false`

**Step 6: Remove `skip-replay` route entirely**

Find and remove the entire block from `// ── Skip replay song ──────────────────────────────────────────────────` through the closing `});` of `app.post("/playlist/skip-replay", ...)` (lines ~1424–1509).

Also remove the `skipReplaySchema` const declaration.

**Step 7: Remove `is_replay` from dashboard stats `replay_count` query**

In `POST /dashboard/stats` (around line 1674), remove the `replayRow` query and update the stats object:

Remove:
```typescript
  const replayRow = db
    .prepare(`SELECT COUNT(*) AS count FROM songs WHERE date = ?1 AND status = 'played'`)
    .get(today) as { count: number };
```

Change:
```typescript
    replay_count: songsRow.count > 0 ? 0 : replayRow.count,
```
To:
```typescript
    replay_count: 0,
```

**Step 8: Run updated mark-played tests**

```bash
bun test packages/server/src/routes/internal.mark-played.test.ts
```

Expected: All tests PASS.

**Step 9: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: Errors only in web package for `is_replay` references — those are fixed in Task 4.

**Step 10: Commit**

```bash
git add packages/server/src/routes/internal.ts packages/server/src/routes/internal.mark-played.test.ts
git rm packages/server/src/routes/internal.playlist-replay.test.ts
git commit -m "feat: remove replay mode routes and playlist fallback tier"
```

---

### Task 4: Remove replay UI from `PlaylistQueueSection.tsx` and `playlist.ts`

**Files:**
- Modify: `packages/web/src/components/PlaylistQueueSection.tsx`
- Modify: `packages/web/src/lib/playlist.ts`

**Step 1: Update `PlaylistQueueSection.tsx`**

Changes needed:
1. Remove `replayConfirmSong` state and all related logic
2. Remove `ReplayBanner` component render (`{data.is_replay && <ReplayBanner />}`)
3. Remove `isReplay` prop from `PlaylistQueueRow` interface and usage
4. Remove `Repeat` from lucide-react imports
5. Remove `ReplayBanner` function component definition
6. Remove `ReplayConfirmModal` function component definition
7. Remove `handleConfirmReplay` function
8. Remove `replayConfirmSong &&` block in JSX
9. Remove `force_replay` logic from `handlePlaySong` (no more confirm-before-replay flow needed)

**Updated imports** (remove `Repeat`, keep others):
```typescript
import { AlertTriangle, ArrowUpDown, ChevronUp, Info, Loader2 } from "lucide-react";
```

Wait — `AlertTriangle` was only used in `ReplayConfirmModal`. Remove it too:
```typescript
import { ArrowUpDown, ChevronUp, Info, Loader2 } from "lucide-react";
```

**Updated `PlaylistQueueSectionProps`** — `data: PlaylistResponse` no longer has `is_replay`:
```typescript
interface PlaylistQueueSectionProps {
  data: PlaylistResponse | undefined;
  userId: string | undefined;
  isAdmin: boolean;
}
```
(No change needed here — it references `PlaylistResponse` which is updated in shared.)

**Remove `replayConfirmSong` state** (line 30):
```typescript
// Remove:
const [replayConfirmSong, setReplayConfirmSong] = useState<PlaylistSong | null>(null);
```

**Update `handlePlaySong`** — remove replay confirm logic (was checking `nowPlaying?.id === song.id` to show confirm dialog, keep the check but just play directly):
```typescript
function handlePlaySong(song: PlaylistSong): void {
  if (pendingSongId === song.id) return;
  requestAutoStartAudio();
  play(song.id);
}
```

**Remove `handleConfirmReplay` function** entirely.

**Remove replay banner** from JSX (line 134):
```typescript
// Remove:
{data.is_replay && <ReplayBanner />}
```

**Update `PlaylistQueueRow` call** — remove `isReplay` prop (line 187):
```typescript
// Remove this line:
isReplay={data.is_replay}
```

**Remove `ReplayConfirmModal` block** from JSX (lines 200–206):
```typescript
// Remove:
{replayConfirmSong && (
  <ReplayConfirmModal
    songTitle={replayConfirmSong.title}
    onCancel={() => setReplayConfirmSong(null)}
    onConfirm={handleConfirmReplay}
  />
)}
```

**Update `PlaylistQueueRowProps`** interface — remove `isReplay`:
```typescript
interface PlaylistQueueRowProps {
  song: PlaylistSong;
  rank: number;
  isOwnSong: boolean;
  userVoted: boolean;
  isAdmin: boolean;
  userFlagged: boolean;
  isPlayPending: boolean;
  onPlay?: (song: PlaylistSong) => void;
  onVote: (songId: number) => void;
  onFlag: (songId: number, reason?: string) => void;
  onUnflag: (songId: number) => void;
}
```

**Update `PlaylistQueueRow` function signature** — remove `isReplay` destructure.

**Remove `isReplay` usage inside the row** (lines 280–285):
```typescript
// Remove:
{isReplay && (
  <div className="flex items-center gap-1">
    <Repeat size={10} className="text-orange-accent" />
    <span className="text-[10px] text-orange-accent">Replay</span>
  </div>
)}
```

**Remove `ReplayBanner` and `ReplayConfirmModal` function components** entirely (lines 357–413).

**Step 2: Update `packages/web/src/lib/playlist.ts`**

Remove `skipReplaySong` server function entirely:
```typescript
// Remove these lines:
const skipReplaySongInput = z.object({
  current_song_id: z.number().int().positive(),
});

export const skipReplaySong = createServerFn({ method: "POST" })
  .inputValidator(skipReplaySongInput)
  .handler(async ({ data }): Promise<NowPlaying | null> => {
    return forwardToServer<NowPlaying | null>("/playlist/skip-replay", {
      current_song_id: data.current_song_id,
    });
  });
```

Also remove `force_replay` from `playSongInput` schema and `playSong` handler:

```typescript
// Before
const playSongInput = z.object({
  song_id: z.number().int().positive(),
  force_replay: z.boolean().optional(),
});

export const playSong = createServerFn({ method: "POST" })
  .inputValidator(playSongInput)
  .handler(async ({ data }): Promise<NowPlaying> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) {
      throw new Error("Not authenticated");
    }
    return forwardToServer<NowPlaying>("/admin/playlist/play-song", {
      session_id: sessionId,
      song_id: data.song_id,
      force_replay: data.force_replay ?? false,
    });
  });

// After
const playSongInput = z.object({
  song_id: z.number().int().positive(),
});

export const playSong = createServerFn({ method: "POST" })
  .inputValidator(playSongInput)
  .handler(async ({ data }): Promise<NowPlaying> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) {
      throw new Error("Not authenticated");
    }
    return forwardToServer<NowPlaying>("/admin/playlist/play-song", {
      session_id: sessionId,
      song_id: data.song_id,
    });
  });
```

**Step 3: Check for other callers of `skipReplaySong` or `force_replay`**

```bash
grep -r "skipReplaySong\|force_replay\|forceReplay\|skip-replay" packages/web/src/
```

Check `usePlayController.ts` — it passes `forceReplay` to `playSong`. Update it:

Read `packages/web/src/hooks/usePlayController.ts` and remove the `forceReplay` parameter.

**Step 4: Type-check**

```bash
pnpm -r typecheck
```

Expected: No errors.

**Step 5: Lint**

```bash
pnpm lint
```

Fix any lint issues with:
```bash
pnpm lint:fix
```

**Step 6: Commit**

```bash
git add packages/web/src/components/PlaylistQueueSection.tsx packages/web/src/lib/playlist.ts packages/web/src/hooks/usePlayController.ts
git commit -m "feat: remove replay mode UI and skipReplaySong server function"
```

---

### Task 5: Final verification

**Step 1: Run all server tests**

```bash
bun test packages/server/src
```

Expected: All tests pass. The deleted `internal.playlist-replay.test.ts` is gone, `audio-advance.test.ts` and `internal.mark-played.test.ts` pass.

**Step 2: Full type-check**

```bash
pnpm -r typecheck
```

Expected: Zero errors.

**Step 3: Full lint**

```bash
pnpm -r lint
```

Expected: Zero errors.

**Step 4: Commit**

```bash
git add -A
git commit -m "chore: final cleanup — verify all tests and types pass"
```

---

## Summary of Changes

| File | Change |
|------|--------|
| `packages/server/src/lib/audio-advance.ts` | Delete votes instead of setting `status='played'`; deduplicate points via `point_events` |
| `packages/server/src/lib/audio-advance.test.ts` | New test file covering new loop behavior |
| `packages/shared/src/types.ts` | Remove `is_replay` from `PlaylistResponse` |
| `packages/server/src/routes/internal.ts` | Remove replay fallback in `playlist/today`, remove `skip-replay` route, update `mark-played` handler, remove `replay_count` query |
| `packages/server/src/routes/internal.mark-played.test.ts` | Update tests for new vote-reset behavior |
| `packages/server/src/routes/internal.playlist-replay.test.ts` | Delete (replay tests no longer relevant) |
| `packages/web/src/components/PlaylistQueueSection.tsx` | Remove `ReplayBanner`, `ReplayConfirmModal`, `isReplay` prop, replay indicators |
| `packages/web/src/lib/playlist.ts` | Remove `skipReplaySong`, remove `force_replay` from `playSong` |
| `packages/web/src/hooks/usePlayController.ts` | Remove `forceReplay` parameter |
