# Auto-Advance on Video End Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** When a YouTube video ends, the current song is marked as `played`, +10 points are awarded to its submitter, and the player automatically loads the next top-ranked active song. When today's active queue is exhausted, the player cycles through today's played songs by vote count (no re-award on replay).

**Architecture:** Client fires `onEnded` callback from `YoutubePlayer` → dashboard calls `markSongPlayed` server function → `POST /internal/playlist/mark-played` sets `status='played'`, awards points, broadcasts queue update → client invalidates queries → `now-playing` endpoint returns next song (active first, played fallback).

**Tech Stack:** react-youtube (`onEnd` prop), TanStack Query `useMutation`, TanStack Start `createServerFn`, Hono route in `internal.ts`, bun:sqlite prepared statements, existing `awardPoints()` helper.

---

## Task 1: Server Route — `POST /internal/playlist/mark-played`

**Files:**
- Modify: `packages/server/src/routes/internal.ts`
- Create: `packages/server/src/routes/internal.mark-played.test.ts`

### Step 1: Write the failing test

Create `packages/server/src/routes/internal.mark-played.test.ts`:

```typescript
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

async function seedSong(addedBy: string, status = "active"): Promise<number> {
  const { todayHCM } = await import("../lib/time.js");
  const youtubeId = `yt-${crypto.randomUUID().slice(0, 8)}`;
  const result = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date, status)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6) RETURNING id`,
    )
    .get(
      `https://youtube.com/watch?v=${youtubeId}`,
      youtubeId,
      "Test Song",
      addedBy,
      todayHCM(),
      status,
    ) as { id: number };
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

  it("marks an active song as played", async () => {
    const songId = await seedSong(userId);

    const res = await post("/playlist/mark-played", { song_id: songId });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(getSongStatus(songId)).toBe("played");
  });

  it("awards +10 points to the song submitter", async () => {
    const songId = await seedSong(userId);
    const before = getUserPoints(userId);

    await post("/playlist/mark-played", { song_id: songId });

    expect(getUserPoints(userId) - before).toBe(10);
  });

  it("is idempotent — calling twice does not double-award points", async () => {
    const songId = await seedSong(userId);
    await post("/playlist/mark-played", { song_id: songId });
    const pointsAfterFirst = getUserPoints(userId);

    const res = await post("/playlist/mark-played", { song_id: songId });

    expect(res.status).toBe(200);
    expect(getUserPoints(userId)).toBe(pointsAfterFirst);
  });

  it("returns 404 when song does not exist", async () => {
    const res = await post("/playlist/mark-played", { song_id: 999999 });

    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.success).toBe(false);
  });

  it("returns 400 when song_id is missing", async () => {
    const res = await post("/playlist/mark-played", {});

    expect(res.status).toBe(400);
  });
});
```

### Step 2: Run test to verify it fails

```bash
bun test packages/server/src/routes/internal.mark-played.test.ts
```

Expected: FAIL — route 404 (route doesn't exist yet)

### Step 3: Implement the route

In `packages/server/src/routes/internal.ts`, find the existing `now-playing` route (around line 1218) and add the new route **before** it. Add the schema at module scope near other playlist schemas, and add the route handler:

```typescript
// ── Mark song as played ───────────────────────────────────────────────

const markPlayedSchema = z.object({
  song_id: z.number().int().positive(),
});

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

  // Idempotent: already played — no re-award
  if (song.status === "played") {
    return c.json({ success: true });
  }

  db.prepare(`UPDATE songs SET status = 'played' WHERE id = ?1`).run(data.song_id);

  awardPoints(song.added_by, POINTS_SONG_PLAYED, "song_played", String(data.song_id));

  const ranked = getRankedSongs();
  broadcastQueueUpdated(ranked);
  await checkNowPlaying();

  return c.json({ success: true });
});
```

**Important:** `POINTS_SONG_PLAYED` is already imported from `@music-player/shared` (check the existing imports at the top of `internal.ts` — if it's not there, add it to the destructured import from `"@music-player/shared"`). The functions `awardPoints`, `getRankedSongs`, `broadcastQueueUpdated`, and `checkNowPlaying` are already imported.

### Step 4: Run test to verify it passes

```bash
bun test packages/server/src/routes/internal.mark-played.test.ts
```

Expected: All 5 tests PASS

### Step 5: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors

### Step 6: Commit

```bash
git add packages/server/src/routes/internal.ts packages/server/src/routes/internal.mark-played.test.ts
git commit -m "feat(server): add POST /internal/playlist/mark-played route"
```

---

## Task 2: Update `now-playing` endpoint — fallback to today's played songs

**Files:**
- Modify: `packages/server/src/routes/internal.ts`
- Create: `packages/server/src/routes/internal.now-playing-fallback.test.ts`

### Step 1: Write the failing test

Create `packages/server/src/routes/internal.now-playing-fallback.test.ts`:

```typescript
import { beforeEach, describe, expect, it } from "bun:test";

const { default: app } = await import("../index.js");
const { default: db } = await import("../lib/db.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

async function createUser(slackId: string): Promise<void> {
  db.prepare(`INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)`).run(
    slackId,
    "Test User",
  );
}

async function seedSong(addedBy: string, status: string, voteCount = 0): Promise<number> {
  const { todayHCM } = await import("../lib/time.js");
  const youtubeId = `yt-${crypto.randomUUID().slice(0, 8)}`;
  const result = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date, status)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6) RETURNING id`,
    )
    .get(
      `https://youtube.com/watch?v=${youtubeId}`,
      youtubeId,
      "Test Song",
      addedBy,
      todayHCM(),
      status,
    ) as { id: number };

  // Add votes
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

function post(path: string, body: unknown = {}) {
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

describe("POST /internal/playlist/now-playing fallback", () => {
  let userId: string;

  beforeEach(async () => {
    userId = `NP-${crypto.randomUUID()}`;
    await createUser(userId);
  });

  it("returns null when no songs exist today", async () => {
    const res = await post("/playlist/now-playing");

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data).toBeNull();
  });

  it("falls back to top played song when no active songs remain", async () => {
    const lowVotes = await seedSong(userId, "played", 1);
    const highVotes = await seedSong(userId, "played", 3);

    const res = await post("/playlist/now-playing");

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data).not.toBeNull();
    // highest-voted played song is returned
    expect(body.data.id).toBe(highVotes);
    // suppress unused variable warning
    void lowVotes;
  });

  it("prefers active song over played song", async () => {
    const playedId = await seedSong(userId, "played", 5);
    const activeId = await seedSong(userId, "active", 1);

    const res = await post("/playlist/now-playing");

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.id).toBe(activeId);
    void playedId;
  });
});
```

### Step 2: Run test to verify it fails

```bash
bun test packages/server/src/routes/internal.now-playing-fallback.test.ts
```

Expected: "falls back to top played song" test FAILS — currently returns `null` when no active songs

### Step 3: Update the `now-playing` route

In `packages/server/src/routes/internal.ts`, find `app.post("/playlist/now-playing", ...)` and update the `if (row)` / fallback section. The query and row type stay the same; add a second query after the first returns null:

```typescript
app.post("/playlist/now-playing", (c) => {
  const today = todayHCM();

  type NowPlayingRow = {
    id: number;
    youtube_id: string;
    title: string;
    thumbnail_url: string | null;
    added_by_name: string;
    vote_count: number;
  };

  const nowPlayingQuery = `
    SELECT
      s.id, s.youtube_id, s.title, s.thumbnail_url,
      u.display_name AS added_by_name,
      COUNT(v.user_id) AS vote_count
    FROM songs s
    LEFT JOIN votes v ON v.song_id = s.id
    JOIN users u ON u.slack_id = s.added_by
    WHERE s.date = ?1 AND s.status = ?2
    GROUP BY s.id
    ORDER BY vote_count DESC, s.created_at ASC
    LIMIT 1`;

  // Primary: top active song
  let row = db.prepare(nowPlayingQuery).get(today, "active") as NowPlayingRow | null;

  // Fallback: top played song from today (cycles without re-awarding)
  if (!row) {
    row = db.prepare(nowPlayingQuery).get(today, "played") as NowPlayingRow | null;
  }

  if (row) {
    const nowPlaying: NowPlaying = {
      id: row.id,
      youtube_id: row.youtube_id,
      title: row.title,
      thumbnail_url: row.thumbnail_url,
      added_by_name: row.added_by_name,
      vote_count: row.vote_count,
    };
    return c.json({ success: true, data: nowPlaying });
  }

  return c.json({ success: true, data: null });
});
```

Note: The original query hardcoded `s.status = 'active'` in the WHERE clause. The refactored version parameterizes the status so the same prepared query shape can be reused for both active and played lookups. Since we're calling `.prepare()` inline (not at module scope), this is fine for this route.

### Step 4: Run test to verify it passes

```bash
bun test packages/server/src/routes/internal.now-playing-fallback.test.ts
```

Expected: All 3 tests PASS

### Step 5: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors

### Step 6: Commit

```bash
git add packages/server/src/routes/internal.ts packages/server/src/routes/internal.now-playing-fallback.test.ts
git commit -m "feat(server): now-playing falls back to today's played songs when queue empty"
```

---

## Task 3: Client — `markSongPlayed` server function

**Files:**
- Modify: `packages/web/src/lib/playlist.ts`

### Step 1: Add the server function

In `packages/web/src/lib/playlist.ts`, add after the existing `fetchDashboardStats` export:

```typescript
import { z } from "zod";

// ... existing imports ...

const markSongPlayedInput = z.object({
  song_id: z.number().int().positive(),
});

export const markSongPlayed = createServerFn({ method: "POST" })
  .inputValidator(markSongPlayedInput)
  .handler(async ({ data }): Promise<void> => {
    await forwardToServer<void>("/playlist/mark-played", {
      song_id: data.song_id,
    });
  });
```

**Note on imports:** `z` from `"zod"` needs to be imported if not already present in `playlist.ts`. Check the top of the file — if `zod` isn't imported, add `import { z } from "zod";`. The `createServerFn` and `forwardToServer` imports are already there.

### Step 2: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors

### Step 3: Commit

```bash
git add packages/web/src/lib/playlist.ts
git commit -m "feat(web): add markSongPlayed server function"
```

---

## Task 4: `YoutubePlayer` — add `onEnded` prop

**Files:**
- Modify: `packages/web/src/components/YoutubePlayer.tsx`

### Step 1: Add `onEnded` prop

In `packages/web/src/components/YoutubePlayer.tsx`, update `YoutubePlayerProps` and the `<YouTube>` element:

```typescript
interface YoutubePlayerProps {
  videoId: string;
  fallbackThumbnail: string;
  onEnded?: () => void;
}

export function YoutubePlayer({ videoId, fallbackThumbnail, onEnded }: YoutubePlayerProps): ReactNode {
  // ... existing state and refs unchanged ...

  // ... existing handleReady, handleError, handleUnmute unchanged ...

  if (hasError) {
    return (
      <img
        src={fallbackThumbnail}
        alt="Now playing"
        className="h-[240px] w-full rounded-xl object-cover"
      />
    );
  }

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-xl">
      <YouTube
        videoId={videoId}
        iframeClassName="absolute inset-0 h-full w-full"
        className="h-full w-full"
        opts={{
          playerVars: {
            autoplay: 1,
            mute: 1,
            controls: 1,
            rel: 0,
            modestbranding: 1,
          },
        }}
        onReady={handleReady}
        onError={handleError}
        onEnd={onEnded}
      />
      {isMuted && (
        <div className="absolute inset-x-0 bottom-0 flex items-center justify-center bg-black/60 py-3">
          <button
            type="button"
            onClick={handleUnmute}
            className="rounded-full bg-white/20 px-4 py-1.5 text-[13px] font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/30"
          >
            🔇 Click to unmute
          </button>
        </div>
      )}
    </div>
  );
}
```

Key change: `onEnd={onEnded}` on the `<YouTube>` component. The `onEnd` prop is react-youtube's name for the video-ended event.

### Step 2: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors

### Step 3: Commit

```bash
git add packages/web/src/components/YoutubePlayer.tsx
git commit -m "feat(web): add onEnded prop to YoutubePlayer"
```

---

## Task 5: Dashboard — wire `onEnded` to `markPlayedMutation`

**Files:**
- Modify: `packages/web/src/routes/_app/index.tsx`

### Step 1: Add the mutation and wire it up

In `packages/web/src/routes/_app/index.tsx`:

1. Add `markSongPlayed` to the import from `"../../lib/playlist.js"`:
   ```typescript
   import { fetchDashboardStats, fetchNowPlaying, fetchTodayPlaylist, markSongPlayed } from "../../lib/playlist.js";
   ```

2. In `DashboardPage`, add the mutation after `skipMutation`:
   ```typescript
   const markPlayedMutation = useMutation({
     mutationFn: (songId: number) => markSongPlayed({ data: { song_id: songId } }),
     onSuccess: () => {
       queryClient.invalidateQueries({ queryKey: ["now-playing"] });
       queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
     },
   });
   ```

3. Pass `onMarkPlayed` down to `NowPlayingPanel`. Update the call site in `DashboardPage`:
   ```typescript
   <NowPlayingPanel
     song={nowPlaying ?? null}
     onVote={(id) => voteMutation.mutate(id)}
     skipUsed={skipStatus?.used ?? false}
     onSkip={(id) => skipMutation.mutate(id)}
     isSkipPending={skipMutation.isPending}
     onMarkPlayed={(id) => markPlayedMutation.mutate(id)}
   />
   ```

4. Update `NowPlayingPanelProps` and `NowPlayingPanel` to accept and pass through `onMarkPlayed`:
   ```typescript
   interface NowPlayingPanelProps {
     song: NowPlaying | null;
     onVote: (songId: number) => void;
     skipUsed: boolean;
     onSkip: (songId: number) => void;
     isSkipPending: boolean;
     onMarkPlayed: (songId: number) => void;
   }

   function NowPlayingPanel({
     song,
     onVote,
     skipUsed,
     onSkip,
     isSkipPending,
     onMarkPlayed,
   }: NowPlayingPanelProps): ReactNode {
     if (!song) {
       return (
         <div className="flex w-[380px] shrink-0 flex-col items-center justify-center gap-3 rounded-xl bg-surface p-6">
           <p className="text-sm text-text-muted">Nothing playing right now.</p>
         </div>
       );
     }

     return (
       <div className="flex w-[380px] shrink-0 flex-col gap-5 rounded-xl bg-surface p-6">
         {/* NOW PLAYING label */}
         <div className="flex items-center gap-2">
           <span className="h-2 w-2 rounded-full bg-green-accent" />
           <span className="text-[11px] font-bold tracking-[1.5px] text-green-accent">
             NOW PLAYING
           </span>
         </div>

         {/* Video player */}
         <YoutubePlayer
           videoId={song.youtube_id}
           fallbackThumbnail={song.thumbnail_url ?? youtubeThumbnail(song.youtube_id)}
           onEnded={() => onMarkPlayed(song.id)}
         />

         {/* Song info */}
         <div className="flex flex-col gap-1.5">
           <span className="font-jakarta text-[22px] font-bold leading-tight text-text-primary">
             {song.title}
           </span>
         </div>

         {/* Controls row */}
         <div className="flex items-center justify-between">
           <span className="text-[12px] text-text-muted">Added by @{song.added_by_name}</span>
           <NpVoteButton voteCount={song.vote_count} onVote={() => onVote(song.id)} />
         </div>

         {/* Lucky Skip button */}
         <LuckySkipButton
           songId={song.id}
           skipUsed={skipUsed}
           onSkip={onSkip}
           isPending={isSkipPending}
         />
       </div>
     );
   }
   ```

### Step 2: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors

### Step 3: Commit

```bash
git add packages/web/src/routes/_app/index.tsx
git commit -m "feat(web): wire onEnded to markPlayed mutation on dashboard"
```

---

## Task 6: Final verification

### Step 1: Run all server tests

```bash
bun test packages/server/src
```

Expected: All tests PASS (no regressions)

### Step 2: Full type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors

### Step 3: Manual smoke test

Start both servers:
```bash
pnpm dev
```

Open `http://localhost:3000`. With a song in the queue:
- Confirm the video autoplays
- Let the video reach the end (or use YouTube controls to seek to the end)
- Confirm the player automatically loads the next song
- Check the DB: `SELECT id, title, status FROM songs WHERE date = date('now');` — played song should show `status = 'played'`
- Check points: `SELECT slack_id, points FROM users;` — submitter should have +10

When all active songs are played:
- Confirm the player falls back to cycling through today's played songs (no new points awarded)

### Step 4: Commit if any lint fixes were needed

Only commit if `pnpm lint:fix` made changes:
```bash
git add -p
git commit -m "chore: lint fixes"
```
