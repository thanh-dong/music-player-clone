# Dashboard UI Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Build the main Dashboard screen (`/`) showing now-playing info, up-next queue, and daily stats.

**Architecture:** Loader in the route fetches stats + now-playing + up-next in parallel; components render the data with 30s auto-refresh via TanStack Query; the existing `toggleVote` server function from `lib/voting.ts` drives the optimistic vote button on Now Playing.

**Tech Stack:** TanStack Start, TanStack Query (`useSuspenseQuery`, `useQueryClient`, `useMutation`), Tailwind v4 custom tokens, lucide-react.

---

## Design Reference

**Design file:** `designs/screen-1-dashboard.pen`

### Design Tokens (from `get_variables`)

| Token | Hex | Tailwind class |
|---|---|---|
| `$page-bg` | `#121212` | `bg-page-bg` |
| `$surface` | `#1E1E1E` | `bg-surface` |
| `$surface-elevated` | `#282828` | `bg-surface-elevated` |
| `$surface-hover` | `#333333` | `bg-surface-hover` / `hover:bg-surface-hover` |
| `$border` | `#333333` | `border-border` |
| `$green-accent` | `#1DB954` | `text-green-accent` / `bg-green-accent` |
| `$orange-accent` | `#FF6B35` | `text-orange-accent` |
| `$yellow-accent` | `#F5A623` | `text-yellow-accent` |
| `$text-primary` | `#FFFFFF` | `text-text-primary` |
| `$text-secondary` | `#B3B3B3` | `text-text-secondary` |
| `$text-muted` | `#6A6A6A` | `text-text-muted` |

### Typography

| Element | Font | Size | Weight |
|---|---|---|---|
| Page title (greeting) | Plus Jakarta Sans (`font-jakarta`) | 28px | 700 |
| Subtitle | Inter | 14px | 400 |
| Reset timer value | JetBrains Mono (`font-mono`) | 13px | 600 |
| Stat value | JetBrains Mono | 32px | 700 |
| Stat label | Inter | 13px | 400 |
| Now Playing label | Inter | 11px | 700, letter-spacing 1.5 |
| NP song title | Plus Jakarta Sans | 22px | 700 |
| NP artist | Inter | 14px | 400 |
| NP added-by | Inter | 12px | 400 |
| Up Next title | Plus Jakarta Sans | 18px | 700 |
| Up Next count label | Inter | 12px | 400 |
| Song row title | Inter | 14px | 600 |
| Song row artist | Inter | 12px | 400 |
| Song row added-by | Inter | 11px | 400 |
| Vote count | JetBrains Mono | 13px | 600 |

### Layout Structure (from design node `2MZuz`)

```
Screen 1 - Dashboard (1440×900, fill: page-bg)
├── Sidebar (240px, XNF93 — already rendered by _app.tsx layout)
└── mainArea (fill_container, padding: [32, 40], gap: 28, layout: vertical)
    ├── header (justify: space_between, align: center)
    │   ├── headerLeft (layout: vertical, gap: 4)
    │   │   ├── "Good afternoon!" (28px, font-jakarta, bold)
    │   │   └── "Here's what's playing at the office today" (14px, text-secondary)
    │   └── headerRight (align: center, gap: 8)
    │       ├── "Playlist resets in" (12px, text-muted)
    │       └── resetTimer chip (bg-surface-elevated, cornerRadius 6, padding [4,10])
    │           └── "06:42:18" (13px, font-mono, green-accent)
    ├── statsRow (layout: horizontal, gap: 16, fill_container)
    │   ├── stat1: Songs Today  (value: green-accent, card: surface, cornerRadius 12, padding 20)
    │   ├── stat2: Total Votes  (value: text-primary)
    │   ├── stat3: Daily Quota  (value: orange-accent, format: "3/5")
    │   └── stat4: Active Users (value: yellow-accent)
    └── contentRow (layout: horizontal, gap: 24, fill_container)
        ├── nowPlaying (width: 380, bg-surface, cornerRadius 12, padding 24, gap: 20)
        │   ├── npLabel row ("NOW PLAYING" dot + text, green-accent, 11px, letter-spacing 1.5)
        │   ├── npArt (fill_container height: 240, cornerRadius 12, image)
        │   ├── npInfo (layout: vertical, gap: 6)
        │   │   ├── title (22px, font-jakarta, bold)
        │   │   └── artist (14px, text-secondary)
        │   └── npControls (align: center, gap: 8, fill_container)
        │       ├── "Added by @username" (12px, text-muted)
        │       └── VoteButton (bg-surface-elevated, rounded-full, padding [6,12])
        │           ├── chevron-up icon (16px, green-accent)
        │           └── vote count (13px, font-mono, text-primary)
        └── upNext (fill_container, bg-surface, cornerRadius 12, padding 24, gap: 12)
            ├── upNextHeader (justify: space_between)
            │   ├── "Up Next" (18px, font-jakarta, bold)
            │   └── "N songs in queue" (12px, text-muted)
            └── songList (layout: vertical, gap: 4, fill_container)
                └── SongCard × 5 (bg-surface-elevated, cornerRadius 8, padding [12,16], gap: 12)
                    ├── thumbnail (48×48, cornerRadius 6)
                    ├── songInfo (fill_container, layout: vertical, gap: 2)
                    │   ├── title (14px, Inter, 600)
                    │   └── artist (12px, text-secondary)
                    └── songMeta (align: center, gap: 12)
                        ├── "by @user" (11px, text-muted)
                        └── vote count badge (bg-surface-elevated, rounded-full, padding [6,12])
```

---

## Task 1: Add `DashboardStats` type and `DASHBOARD_REFRESH_MS` constant

**Files:**
- Modify: `packages/shared/src/types.ts`
- Modify: `packages/shared/src/constants.ts`

**Step 1: Add the `DashboardStats` interface to shared types**

Open `packages/shared/src/types.ts` and add after the `NowPlaying` interface (after line 142):

```typescript
export interface DashboardStats {
  songs_today: number;
  total_votes: number;
  user_songs_today: number;
  user_song_limit: number;
  active_users: number;
  queue_length: number;
}
```

**Step 2: Add constant to shared constants**

`PLAYLIST_POLL_INTERVAL_MS` already exists (30_000). No new constant needed — the dashboard will reuse it.

**Step 3: Type-check**

```bash
pnpm -r typecheck
```

Expected: no errors.

**Step 4: Commit**

```bash
git add packages/shared/src/types.ts
git commit -m "feat(shared): add DashboardStats type"
```

---

## Task 2: Add `POST /internal/dashboard/stats` server route

**Files:**
- Modify: `packages/server/src/routes/internal.ts`

**Step 1: Write the failing test**

Create `packages/server/src/routes/dashboard.test.ts`:

```typescript
import { describe, expect, it } from "bun:test";
import { app } from "../index.js";

const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

describe("POST /internal/dashboard/stats", () => {
  it("returns stats shape without session_id", async () => {
    const res = await app.request("/internal/dashboard/stats", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Internal-Secret": SECRET,
      },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: {
        songs_today: number;
        total_votes: number;
        user_songs_today: number;
        user_song_limit: number;
        active_users: number;
        queue_length: number;
      };
    };
    expect(body.success).toBe(true);
    expect(typeof body.data.songs_today).toBe("number");
    expect(typeof body.data.total_votes).toBe("number");
    expect(typeof body.data.user_songs_today).toBe("number");
    expect(body.data.user_song_limit).toBe(5);
    expect(typeof body.data.active_users).toBe("number");
    expect(typeof body.data.queue_length).toBe("number");
  });

  it("returns 403 without secret", async () => {
    const res = await app.request("/internal/dashboard/stats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(403);
  });
});
```

**Step 2: Run test to confirm it fails**

```bash
bun test packages/server/src/routes/dashboard.test.ts
```

Expected: FAIL (404 — route not found).

**Step 3: Add route to `internal.ts`**

In `packages/server/src/routes/internal.ts`, add the following **before** the `export { app as internalRoutes }` line at the bottom:

```typescript
// ── Dashboard stats ───────────────────────────────────────────────────

const dashboardStatsSchema = z.object({
  session_id: z.string().uuid().optional(),
});

app.post("/dashboard/stats", async (c): Promise<Response> => {
  const [data, error] = await validate(dashboardStatsSchema, c);
  if (error) return error;

  const today = todayHCM();

  // Resolve authenticated user_id if session provided
  let userId: string | null = null;
  if (data.session_id) {
    const now = new Date().toISOString();
    const sessionRow = db
      .prepare(`SELECT user_id FROM sessions WHERE id = ?1 AND expires_at > ?2`)
      .get(data.session_id, now) as { user_id: string } | null;
    if (sessionRow) userId = sessionRow.user_id;
  }

  const songsRow = db
    .prepare(`SELECT COUNT(*) AS count FROM songs WHERE date = ?1 AND status = 'active'`)
    .get(today) as { count: number };

  const votesRow = db
    .prepare(
      `SELECT COUNT(*) AS count FROM votes v
       JOIN songs s ON s.id = v.song_id
       WHERE s.date = ?1 AND s.status = 'active'`,
    )
    .get(today) as { count: number };

  const userSongsRow = userId
    ? (db
        .prepare(
          `SELECT COUNT(*) AS count FROM songs WHERE date = ?1 AND status = 'active' AND added_by = ?2`,
        )
        .get(today, userId) as { count: number })
    : { count: 0 };

  const activeUsersRow = db
    .prepare(
      `SELECT COUNT(DISTINCT slack_id) AS count FROM (
         SELECT added_by AS slack_id FROM songs WHERE date = ?1 AND status = 'active'
         UNION
         SELECT v.user_id AS slack_id FROM votes v
         JOIN songs s ON s.id = v.song_id
         WHERE s.date = ?1 AND s.status = 'active'
       )`,
    )
    .get(today) as { count: number };

  const stats: DashboardStats = {
    songs_today: songsRow.count,
    total_votes: votesRow.count,
    user_songs_today: userSongsRow.count,
    user_song_limit: DAILY_SONG_LIMIT,
    active_users: activeUsersRow.count,
    queue_length: songsRow.count,
  };

  return c.json({ success: true, data: stats });
});
```

Also add the `DashboardStats` import at the top of `internal.ts` where other shared types are imported:

```typescript
import type {
  DashboardStats,
  // ... existing imports ...
} from "@music-player/shared";
```

**Step 4: Run test to confirm it passes**

```bash
bun test packages/server/src/routes/dashboard.test.ts
```

Expected: PASS.

**Step 5: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: no errors.

**Step 6: Commit**

```bash
git add packages/server/src/routes/internal.ts packages/server/src/routes/dashboard.test.ts
git commit -m "feat(server): add POST /internal/dashboard/stats route"
```

---

## Task 3: Add `fetchDashboardStats` server function in web

**Files:**
- Modify: `packages/web/src/lib/playlist.ts` (add the new server function alongside existing playlist functions)

**Step 1: Add server function**

Open `packages/web/src/lib/playlist.ts`. It currently exports `fetchTodayPlaylist` and `fetchNowPlaying`. Add a third export:

```typescript
import type { DashboardStats, NowPlaying, PlaylistResponse } from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { forwardToServer } from "./internal-api.js";

export const fetchDashboardStats = createServerFn({ method: "POST" }).handler(
  async (): Promise<DashboardStats> => {
    const sessionId = getCookie("session_id");
    return forwardToServer<DashboardStats>("/dashboard/stats", {
      session_id: sessionId ?? undefined,
    });
  },
);
```

**Step 2: Type-check**

```bash
pnpm -r typecheck
```

Expected: no errors.

**Step 3: Commit**

```bash
git add packages/web/src/lib/playlist.ts
git commit -m "feat(web): add fetchDashboardStats server function"
```

---

## Task 4: Build the Dashboard route with loader + auto-refresh

**Files:**
- Modify: `packages/web/src/routes/_app/index.tsx`

**Step 1: Replace the placeholder dashboard with the full implementation**

Replace the entire file content of `packages/web/src/routes/_app/index.tsx`:

```typescript
import type { DashboardStats, NowPlaying, PlaylistSong } from "@music-player/shared";
import { DAILY_SONG_LIMIT, PLAYLIST_POLL_INTERVAL_MS } from "@music-player/shared";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronUp } from "lucide-react";
import type { ReactNode } from "react";
import { toggleVote } from "../../lib/voting.js";
import { fetchDashboardStats, fetchNowPlaying, fetchTodayPlaylist } from "../../lib/playlist.js";
import { PagePending } from "../_app.js";

export const Route = createFileRoute("/_app/")({
  pendingComponent: PagePending,
  loader: () =>
    Promise.all([
      fetchDashboardStats(),
      fetchNowPlaying(),
      fetchTodayPlaylist(),
    ]),
  component: DashboardPage,
});

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function DashboardPage(): ReactNode {
  const queryClient = useQueryClient();

  const { data: stats } = useSuspenseQuery({
    queryKey: ["dashboard-stats"],
    queryFn: () => fetchDashboardStats(),
    refetchInterval: PLAYLIST_POLL_INTERVAL_MS,
    staleTime: PLAYLIST_POLL_INTERVAL_MS,
  });

  const { data: nowPlaying } = useSuspenseQuery({
    queryKey: ["now-playing"],
    queryFn: () => fetchNowPlaying(),
    refetchInterval: PLAYLIST_POLL_INTERVAL_MS,
    staleTime: PLAYLIST_POLL_INTERVAL_MS,
  });

  const { data: playlist } = useSuspenseQuery({
    queryKey: ["playlist-today"],
    queryFn: () => fetchTodayPlaylist(),
    refetchInterval: PLAYLIST_POLL_INTERVAL_MS,
    staleTime: PLAYLIST_POLL_INTERVAL_MS,
  });

  const upNext = (playlist?.songs ?? []).slice(1, 6);
  const isFallback = playlist?.is_fallback ?? false;

  const voteMutation = useMutation({
    mutationFn: (songId: number) => toggleVote({ data: { song_id: songId } }),
    onMutate: async (songId) => {
      // Optimistic update on now-playing
      await queryClient.cancelQueries({ queryKey: ["now-playing"] });
      const prev = queryClient.getQueryData<NowPlaying | null>(["now-playing"]);
      if (prev && prev.id === songId) {
        queryClient.setQueryData<NowPlaying>(["now-playing"], {
          ...prev,
          vote_count: prev.vote_count + 1,
        });
      }
      return { prev };
    },
    onError: (_err, _songId, context) => {
      if (context?.prev !== undefined) {
        queryClient.setQueryData(["now-playing"], context.prev);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["now-playing"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
  });

  return (
    <>
      {isFallback && (
        <div className="rounded-lg bg-surface-elevated px-4 py-3 text-sm text-text-secondary">
          Playing yesterday&apos;s favorites — no songs added today yet.
        </div>
      )}
      <DashboardHeader queueLength={stats?.queue_length ?? 0} />
      <StatsRow stats={stats ?? null} />
      <div className="flex flex-1 gap-6 overflow-hidden">
        <NowPlayingPanel
          song={nowPlaying ?? null}
          onVote={(id) => voteMutation.mutate(id)}
        />
        <UpNextPanel songs={upNext} totalQueue={stats?.queue_length ?? 0} />
      </div>
    </>
  );
}

// ── Dashboard Header ──────────────────────────────────────────────────

interface DashboardHeaderProps {
  queueLength: number;
}

function DashboardHeader({ queueLength }: DashboardHeaderProps): ReactNode {
  return (
    <div className="flex items-center justify-between">
      <div className="flex flex-col gap-1">
        <h1 className="font-jakarta text-[28px] font-bold text-text-primary">
          {getGreeting()}!
        </h1>
        <p className="text-[14px] text-text-secondary">
          Here&apos;s what&apos;s playing at the office today
        </p>
      </div>
      <div className="flex items-center gap-2">
        <span className="text-[12px] text-text-muted">Playlist resets in</span>
        <div className="rounded-md bg-surface-elevated px-[10px] py-1">
          <span className="font-mono text-[13px] font-semibold text-green-accent">
            {queueLength} {queueLength === 1 ? "song" : "songs"} in queue
          </span>
        </div>
      </div>
    </div>
  );
}

// ── Stats Row ─────────────────────────────────────────────────────────

interface StatsRowProps {
  stats: DashboardStats | null;
}

function StatsRow({ stats }: StatsRowProps): ReactNode {
  const userLimit = stats?.user_song_limit ?? DAILY_SONG_LIMIT;

  return (
    <div className="grid grid-cols-4 gap-4">
      <StatCard label="Songs Today" value={String(stats?.songs_today ?? 0)} valueColor="text-green-accent" />
      <StatCard label="Total Votes" value={String(stats?.total_votes ?? 0)} valueColor="text-text-primary" />
      <StatCard
        label="Daily Quota"
        value={`${stats?.user_songs_today ?? 0}/${userLimit}`}
        valueColor="text-orange-accent"
      />
      <StatCard label="Active Users" value={String(stats?.active_users ?? 0)} valueColor="text-yellow-accent" />
    </div>
  );
}

// ── Stat Card ─────────────────────────────────────────────────────────

interface StatCardProps {
  label: string;
  value: string;
  valueColor: string;
}

function StatCard({ label, value, valueColor }: StatCardProps): ReactNode {
  return (
    <div className="flex flex-col gap-1 rounded-xl bg-surface p-5">
      <span className={`font-mono text-[32px] font-bold ${valueColor}`}>{value}</span>
      <span className="text-[13px] text-text-secondary">{label}</span>
    </div>
  );
}

// ── Now Playing Panel ─────────────────────────────────────────────────

interface NowPlayingPanelProps {
  song: NowPlaying | null;
  onVote: (songId: number) => void;
}

function NowPlayingPanel({ song, onVote }: NowPlayingPanelProps): ReactNode {
  if (!song) {
    return (
      <div className="flex w-[380px] shrink-0 flex-col items-center justify-center gap-3 rounded-xl bg-surface p-6">
        <p className="text-sm text-text-muted">Nothing playing right now.</p>
      </div>
    );
  }

  const thumbnail =
    song.thumbnail_url ?? `https://img.youtube.com/vi/${song.youtube_id}/mqdefault.jpg`;

  return (
    <div className="flex w-[380px] shrink-0 flex-col gap-5 rounded-xl bg-surface p-6">
      {/* NOW PLAYING label */}
      <div className="flex items-center gap-2">
        <span className="h-2 w-2 rounded-full bg-green-accent" />
        <span className="text-[11px] font-bold tracking-[1.5px] text-green-accent">
          NOW PLAYING
        </span>
      </div>

      {/* Artwork */}
      <img
        src={thumbnail}
        alt={song.title}
        className="h-[240px] w-full rounded-xl object-cover"
      />

      {/* Song info */}
      <div className="flex flex-col gap-1.5">
        <span className="font-jakarta text-[22px] font-bold leading-tight text-text-primary">
          {song.title}
        </span>
      </div>

      {/* Controls row */}
      <div className="flex items-center justify-between">
        <span className="text-[12px] text-text-muted">
          Added by @{song.added_by_name}
        </span>
        <NpVoteButton voteCount={song.vote_count} onVote={() => onVote(song.id)} />
      </div>
    </div>
  );
}

// ── Now-Playing Vote Button ───────────────────────────────────────────

interface NpVoteButtonProps {
  voteCount: number;
  onVote: () => void;
}

function NpVoteButton({ voteCount, onVote }: NpVoteButtonProps): ReactNode {
  return (
    <button
      type="button"
      onClick={onVote}
      className="flex items-center gap-1.5 rounded-full bg-surface-elevated px-3 py-1.5 transition-colors hover:bg-surface-hover"
    >
      <ChevronUp size={16} className="text-green-accent" strokeWidth={2.5} />
      <span className="font-mono text-[13px] font-semibold text-text-primary">{voteCount}</span>
    </button>
  );
}

// ── Up Next Panel ─────────────────────────────────────────────────────

interface UpNextPanelProps {
  songs: PlaylistSong[];
  totalQueue: number;
}

function UpNextPanel({ songs, totalQueue }: UpNextPanelProps): ReactNode {
  return (
    <div className="flex flex-1 flex-col gap-3 overflow-hidden rounded-xl bg-surface p-6">
      <div className="flex items-center justify-between">
        <span className="font-jakarta text-[18px] font-bold text-text-primary">Up Next</span>
        <Link
          to="/playlist"
          className="text-[12px] text-text-muted transition-colors hover:text-text-secondary"
        >
          {totalQueue} {totalQueue === 1 ? "song" : "songs"} in queue
        </Link>
      </div>

      {songs.length === 0 ? (
        <p className="text-sm text-text-muted">Nothing queued up yet.</p>
      ) : (
        <div className="flex flex-col gap-1">
          {songs.map((song) => (
            <UpNextSongRow key={song.id} song={song} />
          ))}
        </div>
      )}
    </div>
  );
}

// ── Up Next Song Row ──────────────────────────────────────────────────

interface UpNextSongRowProps {
  song: PlaylistSong;
}

function UpNextSongRow({ song }: UpNextSongRowProps): ReactNode {
  const thumbnail =
    song.thumbnail_url ?? `https://img.youtube.com/vi/${song.youtube_id}/mqdefault.jpg`;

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
        <span className="text-[11px] text-text-muted">by @{song.added_by}</span>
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

**Step 2: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: no errors.

**Step 3: Lint fix if needed**

```bash
pnpm lint:fix
```

**Step 4: Commit**

```bash
git add packages/web/src/routes/_app/index.tsx
git commit -m "feat(web): implement Dashboard route with now-playing, up-next, and stats"
```

---

## Task 5: Smoke test and verify

**Step 1: Start the dev servers**

```bash
pnpm dev
```

**Step 2: Manual verification checklist**

Open `http://localhost:3000/` and verify:

- [ ] Greeting changes based on time of day (morning/afternoon/evening)
- [ ] "Playlist resets in" chip visible in header
- [ ] 4 stat cards visible: Songs Today, Total Votes, Daily Quota, Active Users
- [ ] Daily Quota shows `{n}/5` format
- [ ] Now Playing panel shows thumbnail, title, added-by, vote count
  - If no songs today: shows "Nothing playing right now."
- [ ] Voting button on Now Playing works (vote count changes)
- [ ] Up Next shows ranks #2–6 from today's playlist
  - If no songs today: shows "Nothing queued up yet."
- [ ] "N songs in queue" link in Up Next header navigates to `/playlist`
- [ ] Fallback banner appears when `is_fallback: true`

**Step 3: Run full type-check one final time**

```bash
pnpm -r typecheck
```

Expected: no errors.

---

## Acceptance Criteria Mapping

| Criterion | Task |
|---|---|
| Dashboard shows correct now-playing song (rank #1) | Task 4 |
| Up Next shows songs ranked #2–6 | Task 4 |
| Stats cards show accurate counts | Tasks 2, 3, 4 |
| Daily Bonus shows `{user_count}/5` correctly | Tasks 1, 2, 4 |
| Greeting changes based on time of day | Task 4 |
| Dashboard auto-refreshes every 30s | Task 4 (`refetchInterval: PLAYLIST_POLL_INTERVAL_MS`) |
| Empty queue shows fallback banner | Task 4 |
| Vote button on Now Playing works correctly | Task 4 |
| `pnpm -r typecheck` passes | All tasks |
