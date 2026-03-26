# Replay Mode Queue/Playlist UI — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** When all today's songs have been played, show them in the queue/playlist UI with replay indicators instead of empty state.

**Architecture:** The server's `/playlist/today` endpoint currently only returns `active` songs — when all songs are `played`, it returns an empty array even though `/playlist/now-playing` correctly falls back to played songs. We add a replay fallback to `/playlist/today` and `/dashboard/stats`, extend `PlaylistResponse` and `DashboardStats` with replay metadata, then update the dashboard and playlist page to show replay banners + per-row badges.

**Tech Stack:** TypeScript, Hono (Bun), TanStack Start/React 19, TanStack Query, Tailwind v4, Zod, bun:sqlite

---

### Task 1: Add `is_replay` and `replay_count` to shared types

**Files:**
- Modify: `packages/shared/src/types.ts:129-133` (`PlaylistResponse`)
- Modify: `packages/shared/src/types.ts:144-152` (`DashboardStats`)

**Step 1: Add `is_replay` to `PlaylistResponse`**

In `packages/shared/src/types.ts`, update the `PlaylistResponse` interface:

```typescript
export interface PlaylistResponse {
  songs: PlaylistSong[];
  is_fallback: boolean;
  fallback_date: string | null;
  is_replay: boolean;
}
```

**Step 2: Add `replay_count` to `DashboardStats`**

In `packages/shared/src/types.ts`, update the `DashboardStats` interface:

```typescript
export interface DashboardStats {
  songs_today: number;
  total_votes: number;
  user_songs_today: number;
  user_song_limit: number;
  active_users: number;
  queue_length: number;
  user_streak_days: number;
  replay_count: number;
}
```

**Step 3: Type-check**

Run: `pnpm -r typecheck`
Expected: Type errors in server and web where `is_replay` / `replay_count` are now required but not yet provided. This confirms the types propagate correctly. We'll fix these in subsequent tasks.

**Step 4: Commit**

```
feat(shared): add is_replay and replay_count to PlaylistResponse and DashboardStats
```

---

### Task 2: Server — `/playlist/today` replay fallback

**Files:**
- Modify: `packages/server/src/routes/internal.ts:1123-1217`
- Test: `packages/server/src/routes/internal.playlist-replay.test.ts` (create)

**Context:** Currently, when `rows.length === 0` (no active songs), the endpoint tries yesterday's history, then returns empty. We need to insert a new fallback step between "no active songs" and "try yesterday": query today's `played` songs.

**Step 1: Write the failing tests**

Create `packages/server/src/routes/internal.playlist-replay.test.ts`:

```typescript
import { beforeEach, describe, expect, it } from "bun:test";

const { default: app } = await import("../index.js");
const { default: db } = await import("../lib/db.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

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

function createUser(slackId: string): void {
  db.prepare(`INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)`).run(
    slackId,
    "Test User",
  );
}

async function seedSong(
  addedBy: string,
  status: string,
  voteCount = 0,
): Promise<number> {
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
      `Song ${youtubeId}`,
      addedBy,
      todayHCM(),
      status,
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

describe("POST /internal/playlist/today — replay mode", () => {
  let userId: string;

  beforeEach(async () => {
    userId = `RPL-${crypto.randomUUID()}`;
    createUser(userId);
    const { todayHCM } = await import("../lib/time.js");
    db.prepare(`DELETE FROM votes WHERE song_id IN (SELECT id FROM songs WHERE date = ?1)`).run(
      todayHCM(),
    );
    db.prepare(`DELETE FROM songs WHERE date = ?1`).run(todayHCM());
  });

  it("returns played songs with is_replay=true when no active songs remain", async () => {
    await seedSong(userId, "played", 3);
    await seedSong(userId, "played", 1);

    const res = await post("/playlist/today");
    expect(res.status).toBe(200);

    const body = (await res.json()) as {
      success: boolean;
      data: { songs: unknown[]; is_replay: boolean; is_fallback: boolean };
    };
    expect(body.success).toBe(true);
    expect(body.data.is_replay).toBe(true);
    expect(body.data.is_fallback).toBe(false);
    expect(body.data.songs).toHaveLength(2);
  });

  it("orders replayed songs by vote count descending", async () => {
    const lowId = await seedSong(userId, "played", 1);
    const highId = await seedSong(userId, "played", 5);

    const res = await post("/playlist/today");
    const body = (await res.json()) as {
      success: boolean;
      data: { songs: { id: number; rank: number }[] };
    };
    expect(body.data.songs[0].id).toBe(highId);
    expect(body.data.songs[0].rank).toBe(1);
    expect(body.data.songs[1].id).toBe(lowId);
    expect(body.data.songs[1].rank).toBe(2);
  });

  it("returns is_replay=false when active songs exist", async () => {
    await seedSong(userId, "active", 2);
    await seedSong(userId, "played", 5);

    const res = await post("/playlist/today");
    const body = (await res.json()) as {
      success: boolean;
      data: { songs: unknown[]; is_replay: boolean };
    };
    expect(body.data.is_replay).toBe(false);
    // Only active songs returned (not played)
    expect(body.data.songs).toHaveLength(1);
  });

  it("prefers replay over yesterday fallback", async () => {
    // Seed played songs for today
    await seedSong(userId, "played", 2);

    const res = await post("/playlist/today");
    const body = (await res.json()) as {
      success: boolean;
      data: { is_replay: boolean; is_fallback: boolean; songs: unknown[] };
    };
    expect(body.data.is_replay).toBe(true);
    expect(body.data.is_fallback).toBe(false);
    expect(body.data.songs).toHaveLength(1);
  });
});
```

**Step 2: Run tests to verify they fail**

Run: `bun test packages/server/src/routes/internal.playlist-replay.test.ts`
Expected: FAIL — `is_replay` is undefined, songs array is empty in replay scenario.

**Step 3: Implement the replay fallback**

In `packages/server/src/routes/internal.ts`, modify the `/playlist/today` handler. After the active-songs query returns empty (`rows.length === 0`), add a replay query **before** the yesterday fallback.

Replace the section from `if (rows.length > 0) {` through the end of the handler (lines ~1173-1216) with:

```typescript
  if (rows.length > 0) {
    const songs: PlaylistSong[] = rows.map(({ is_skipped: _, ...row }, index) => ({
      ...row,
      rank: index + 1,
      user_flagged: row.user_flagged === 1,
    }));
    const response: PlaylistResponse = {
      songs,
      is_fallback: false,
      fallback_date: null,
      is_replay: false,
    };
    return c.json({ success: true, data: response });
  }

  // Replay fallback: today's played songs in vote order
  const replayRows = db
    .prepare(
      `SELECT
         s.id, s.youtube_id, s.title, s.thumbnail_url,
         s.added_by,
         u.display_name AS added_by_name,
         COUNT(DISTINCT v.user_id) AS vote_count,
         s.created_at,
         MAX(CASE WHEN f.user_id = ?1 THEN 1 ELSE 0 END) AS user_flagged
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
    const songs: PlaylistSong[] = replayRows.map((row, index) => ({
      ...row,
      rank: index + 1,
      user_flagged: row.user_flagged === 1,
    }));
    const response: PlaylistResponse = {
      songs,
      is_fallback: false,
      fallback_date: null,
      is_replay: true,
    };
    return c.json({ success: true, data: response });
  }

  // Fallback: try yesterday's history
```

Also update the two existing `PlaylistResponse` constructions (yesterday fallback + empty response) to include `is_replay: false`.

**Step 4: Run tests to verify they pass**

Run: `bun test packages/server/src/routes/internal.playlist-replay.test.ts`
Expected: All 4 tests PASS.

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: Fewer type errors now. Remaining errors will be in dashboard stats and web code (fixed in later tasks).

**Step 6: Commit**

```
feat(server): add replay fallback to /playlist/today when all songs played
```

---

### Task 3: Server — `replay_count` in `/dashboard/stats`

**Files:**
- Modify: `packages/server/src/routes/internal.ts:1310-1375`
- Test: `packages/server/src/routes/internal.dashboard-replay.test.ts` (create)

**Step 1: Write the failing test**

Create `packages/server/src/routes/internal.dashboard-replay.test.ts`:

```typescript
import { beforeEach, describe, expect, it } from "bun:test";

const { default: app } = await import("../index.js");
const { default: db } = await import("../lib/db.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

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

async function seedSong(status: string): Promise<void> {
  const { todayHCM } = await import("../lib/time.js");
  const userId = `U-${crypto.randomUUID()}`;
  db.prepare(`INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)`).run(
    userId,
    "Test",
  );
  const youtubeId = `yt-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(
    `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date, status)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
  ).run(`https://youtube.com/watch?v=${youtubeId}`, youtubeId, "Song", userId, todayHCM(), status);
}

describe("POST /internal/dashboard/stats — replay_count", () => {
  beforeEach(async () => {
    const { todayHCM } = await import("../lib/time.js");
    db.prepare(`DELETE FROM votes WHERE song_id IN (SELECT id FROM songs WHERE date = ?1)`).run(
      todayHCM(),
    );
    db.prepare(`DELETE FROM songs WHERE date = ?1`).run(todayHCM());
  });

  it("returns replay_count=0 when active songs exist", async () => {
    await seedSong("active");
    await seedSong("active");
    await seedSong("played");

    const res = await post("/dashboard/stats");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { queue_length: number; replay_count: number };
    };
    expect(body.data.queue_length).toBe(2);
    expect(body.data.replay_count).toBe(0);
  });

  it("returns replay_count with count of played songs when no active songs", async () => {
    await seedSong("played");
    await seedSong("played");
    await seedSong("played");

    const res = await post("/dashboard/stats");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { queue_length: number; replay_count: number };
    };
    expect(body.data.queue_length).toBe(0);
    expect(body.data.replay_count).toBe(3);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `bun test packages/server/src/routes/internal.dashboard-replay.test.ts`
Expected: FAIL — `replay_count` is undefined.

**Step 3: Implement replay_count**

In `packages/server/src/routes/internal.ts`, in the `/dashboard/stats` handler, add the replay count query after the existing `songsRow` query (around line 1328):

```typescript
  const replayRow = db
    .prepare(
      `SELECT COUNT(*) AS count FROM songs WHERE date = ?1 AND status = 'played'`,
    )
    .get(today) as { count: number };
```

Then update the `stats` object (around line 1364) to include:

```typescript
  const stats: DashboardStats = {
    songs_today: songsRow.count,
    total_votes: votesRow.count,
    user_songs_today: userSongsRow.count,
    user_song_limit: DAILY_SONG_LIMIT,
    active_users: activeUsersRow.count,
    queue_length: songsRow.count,
    user_streak_days: userStreakRow?.streak_days ?? 0,
    replay_count: songsRow.count > 0 ? 0 : replayRow.count,
  };
```

Logic: `replay_count` is only non-zero when `queue_length` (active count) is 0. This gives the UI the dual-state info it needs.

**Step 4: Run tests to verify they pass**

Run: `bun test packages/server/src/routes/internal.dashboard-replay.test.ts`
Expected: PASS.

**Step 5: Run all existing dashboard tests to ensure no regression**

Run: `bun test packages/server/src/routes/internal.dashboard.test.ts`
Expected: PASS (existing tests don't check `replay_count`, so they should still pass).

**Step 6: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: Server package should now type-check clean. Web may still have errors (fixed in Task 4+).

**Step 7: Commit**

```
feat(server): add replay_count to dashboard stats endpoint
```

---

### Task 4: Web — Dashboard header shows "0 active, N replaying"

**Files:**
- Modify: `packages/web/src/routes/_app/index.tsx:137-157` (`DashboardHeader`)

**Step 1: Update DashboardHeader to accept replay_count**

In `packages/web/src/routes/_app/index.tsx`, update the `DashboardHeaderProps` interface and component:

```typescript
interface DashboardHeaderProps {
  queueLength: number;
  replayCount: number;
}

function DashboardHeader({ queueLength, replayCount }: DashboardHeaderProps): ReactNode {
  const isReplaying = queueLength === 0 && replayCount > 0;

  return (
    <div className="flex items-center justify-between">
      <div className="flex flex-col gap-1">
        <h1 className="font-jakarta text-[28px] font-bold text-text-primary">{getGreeting()}!</h1>
        <p className="text-[14px] text-text-secondary">
          Here&apos;s what&apos;s playing at the office today
        </p>
      </div>
      <div className="rounded-md bg-surface-elevated px-[10px] py-1">
        <span className="font-mono text-[13px] font-semibold text-green-accent">
          {isReplaying
            ? `0 active, ${replayCount} replaying`
            : `${queueLength} ${queueLength === 1 ? "song" : "songs"} in queue`}
        </span>
      </div>
    </div>
  );
}
```

**Step 2: Pass replayCount from DashboardPage**

In `DashboardPage` (same file), update the `DashboardHeader` usage (around line 118):

```typescript
<DashboardHeader
  queueLength={stats?.queue_length ?? 0}
  replayCount={stats?.replay_count ?? 0}
/>
```

**Step 3: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: Should pass now for the header changes. May still have issues in other components if `is_replay` is used.

**Step 4: Commit**

```
feat(web): show replay count in dashboard header
```

---

### Task 5: Web — UpNextPanel shows replay songs with badge

**Files:**
- Modify: `packages/web/src/routes/_app/index.tsx:62-69` (upNext derivation)
- Modify: `packages/web/src/routes/_app/index.tsx:305-369` (`UpNextPanel`, `UpNextSongRow`)

**Step 1: Pass `is_replay` to UpNextPanel**

In `DashboardPage`, update the UpNextPanel call (around line 129):

```typescript
<UpNextPanel
  songs={upNext}
  totalQueue={stats?.queue_length ?? 0}
  isReplay={playlist?.is_replay ?? false}
  replayCount={stats?.replay_count ?? 0}
/>
```

**Step 2: Update UpNextPanel to show replay indicator**

Import `Repeat` icon from lucide-react at the top of the file (add to existing import):

```typescript
import { ChevronUp, Repeat } from "lucide-react";
```

Update the `UpNextPanel` component:

```typescript
interface UpNextPanelProps {
  songs: PlaylistSong[];
  totalQueue: number;
  isReplay: boolean;
  replayCount: number;
}

function UpNextPanel({ songs, totalQueue, isReplay, replayCount }: UpNextPanelProps): ReactNode {
  return (
    <div className="flex flex-1 flex-col gap-3 overflow-hidden rounded-xl bg-surface p-6">
      <div className="flex items-center justify-between">
        <span className="font-jakarta text-[18px] font-bold text-text-primary">Up Next</span>
        <Link
          to="/playlist"
          className="text-[12px] text-text-muted transition-colors hover:text-text-secondary"
        >
          {isReplay
            ? `${replayCount} ${replayCount === 1 ? "song" : "songs"} replaying`
            : `${totalQueue} ${totalQueue === 1 ? "song" : "songs"} in queue`}
        </Link>
      </div>

      {isReplay && (
        <div className="flex items-center gap-2 rounded-lg bg-surface-elevated px-3 py-2">
          <Repeat size={14} className="text-orange-accent" />
          <span className="text-[12px] text-text-secondary">
            All songs played — replaying in vote order
          </span>
        </div>
      )}

      {songs.length === 0 ? (
        <p className="text-sm text-text-muted">Nothing queued up yet.</p>
      ) : (
        <div className="flex flex-col gap-1">
          {songs.map((song) => (
            <UpNextSongRow key={song.id} song={song} isReplay={isReplay} />
          ))}
        </div>
      )}
    </div>
  );
}
```

**Step 3: Add replay badge to UpNextSongRow**

```typescript
interface UpNextSongRowProps {
  song: PlaylistSong;
  isReplay: boolean;
}

function UpNextSongRow({ song, isReplay }: UpNextSongRowProps): ReactNode {
  const thumbnail = song.thumbnail_url ?? youtubeThumbnail(song.youtube_id);

  return (
    <div className="flex items-center gap-3 rounded-lg bg-surface-elevated px-4 py-3">
      <img
        src={thumbnail}
        alt={song.title}
        className="h-12 w-12 shrink-0 rounded-md object-cover"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[14px] font-semibold text-text-primary">{song.title}</span>
        <span className="text-[12px] text-text-secondary">{song.added_by_name}</span>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-0.5">
        {isReplay && (
          <div className="flex items-center gap-1">
            <Repeat size={10} className="text-orange-accent" />
            <span className="text-[10px] text-orange-accent">Replay</span>
          </div>
        )}
        <div className="flex items-center gap-1 rounded-full bg-surface px-2.5 py-1">
          <ChevronUp size={12} className="text-green-accent" strokeWidth={2.5} />
          <span className="font-mono text-[13px] font-semibold text-text-primary">
            {song.vote_count}
          </span>
        </div>
      </div>
    </div>
  );
}
```

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: PASS.

**Step 5: Commit**

```
feat(web): show replay banner and per-row badges in Up Next panel
```

---

### Task 6: Web — Playlist page replay banner and per-row badge

**Files:**
- Modify: `packages/web/src/routes/_app/playlist.tsx`

**Step 1: Add replay banner component**

Add a `ReplayBanner` component below the existing `FallbackBanner` in `playlist.tsx`:

```typescript
function ReplayBanner(): ReactNode {
  return (
    <div className="flex items-center gap-2 rounded-lg bg-surface px-4 py-3">
      <Repeat size={16} className="text-orange-accent" />
      <span className="text-sm text-text-secondary">
        All songs played — replaying in vote order
      </span>
    </div>
  );
}
```

**Step 2: Import Repeat icon**

Add `Repeat` to the existing lucide-react import (alongside `ArrowUpDown`, `ChevronUp`, `Clock`, `Info`):

```typescript
import { ArrowUpDown, ChevronUp, Clock, Info, Repeat } from "lucide-react";
```

**Step 3: Render ReplayBanner in PlaylistPage**

In the `PlaylistPage` component, add the banner after the fallback banner check (around line 57):

```typescript
{data.is_fallback && <FallbackBanner fallbackDate={data.fallback_date} />}
{data.is_replay && <ReplayBanner />}
```

**Step 4: Add replay badge to PlaylistRow**

Update the `PlaylistRowProps` interface and component to accept `isReplay`:

```typescript
interface PlaylistRowProps {
  song: PlaylistSong;
  isOwnSong: boolean;
  isAdmin: boolean;
  userFlagged: boolean;
  onFlag: (songId: number, reason?: string) => void;
  isReplay: boolean;
}
```

In `PlaylistRow`, destructure `isReplay` and add the badge next to the vote badge:

After the `<VoteBadge>` div (around line 212-214), add a replay indicator:

```typescript
<div className="flex w-20 items-center justify-end gap-2">
  {isReplay && <Repeat size={12} className="text-orange-accent" />}
  <VoteBadge count={song.vote_count} />
</div>
```

Remove the existing wrapper `<div className="flex w-20 justify-end">` and replace with the above.

**Step 5: Pass isReplay to each PlaylistRow**

In the `PlaylistPage` component, update the `PlaylistRow` call (around line 66-73):

```typescript
<PlaylistRow
  key={song.id}
  song={song}
  isOwnSong={song.added_by === user?.slack_id}
  isAdmin={user?.is_admin ?? false}
  userFlagged={song.user_flagged}
  onFlag={(songId, reason) => flagMutation.mutate({ song_id: songId, reason })}
  isReplay={data.is_replay}
/>
```

**Step 6: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: PASS.

**Step 7: Commit**

```
feat(web): show replay banner and per-row badges on playlist page
```

---

### Task 7: Run all server tests + type-check + lint

**Files:** None (verification only)

**Step 1: Run all server tests**

Run: `bun test packages/server/src`
Expected: All tests PASS, including existing tests and the new replay tests.

**Step 2: Full type-check**

Run: `pnpm -r typecheck`
Expected: Clean across all packages.

**Step 3: Lint**

Run: `pnpm lint`
Expected: No errors.

**Step 4: Commit (if any lint fixes were needed)**

```
fix: lint fixes for replay mode
```

---

## Summary of Changes

| File | Change |
|------|--------|
| `packages/shared/src/types.ts` | Add `is_replay` to `PlaylistResponse`, `replay_count` to `DashboardStats` |
| `packages/server/src/routes/internal.ts` | Replay fallback in `/playlist/today`, `replay_count` in `/dashboard/stats` |
| `packages/server/src/routes/internal.playlist-replay.test.ts` | New test file for playlist replay |
| `packages/server/src/routes/internal.dashboard-replay.test.ts` | New test file for dashboard replay_count |
| `packages/web/src/routes/_app/index.tsx` | Dashboard header dual-count, UpNext replay banner + badge |
| `packages/web/src/routes/_app/playlist.tsx` | Playlist page replay banner + per-row badge |
