# Song History & Archive Browser Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Add a `/history` page that lets users browse past daily playlists, showing ranked songs with vote counts and who added them — read-only, no voting.

**Architecture:** Two new `POST /internal/history/*` routes added directly to `packages/server/src/routes/internal.ts`. A new server-function file `packages/web/src/lib/history.ts` proxies to those endpoints. A new route `packages/web/src/routes/_app/history.tsx` renders the date list and snapshot view. A "History" nav entry is added to the Sidebar.

**Tech Stack:** Hono (server routes), bun:sqlite (prepared statements), TanStack Start server functions, TanStack Router file-based routing, TanStack Query (`useSuspenseQuery`), Tailwind v4, Zod, `@music-player/shared` types.

---

## Design Reference

No dedicated `.pen` design file exists for the history page. The UI follows the same visual language as the existing app:
- **Colors:** `bg-page-bg`, `bg-surface`, `bg-surface-elevated`, `bg-surface-hover`
- **Typography:** `font-jakarta` for headings (`text-[28px] font-bold text-text-primary`), `text-sm text-text-secondary` for body
- **Spacing/layout:** `px-10 py-8` outer padding (provided by `_app.tsx`), `gap-7` between sections, `rounded-xl` cards, `p-6` card padding
- **Accent:** `text-green-accent` for highlights
- **Pattern:** Two-column layout used on leaderboard — sidebar list on left, detail panel on right

---

## Snapshot Type

The `history` table stores a JSON array of `SnapshotRow` objects (defined in `reset-scheduler.ts`):

```typescript
type SnapshotRow = {
  id: number;
  youtube_id: string;
  title: string;
  thumbnail_url: string | null;
  added_by_name: string;
  vote_count: number;
  created_at: string;
};
```

These are already stored sorted by `vote_count DESC, created_at ASC` — rank is derived by array index.

---

## Task 1: Add shared types for history

**Files:**
- Modify: `packages/shared/src/types.ts`
- Modify: `packages/shared/src/index.ts` (verify exports — no change needed if `types.ts` is re-exported wholesale)

**Step 1: Add types**

Append to `packages/shared/src/types.ts`:

```typescript
export interface HistoryDate {
  date: string;        // YYYY-MM-DD
  song_count: number;
  top_song_title: string | null;
}

export interface HistorySong {
  rank: number;
  youtube_id: string;
  title: string;
  thumbnail_url: string | null;
  added_by_name: string;
  vote_count: number;
}

export interface HistorySnapshot {
  date: string;
  songs: HistorySong[];
}
```

**Step 2: Type-check**

```bash
pnpm -r typecheck
```
Expected: no errors.

**Step 3: Commit**

```bash
git add packages/shared/src/types.ts
git commit -m "feat(history): add HistoryDate, HistorySong, HistorySnapshot shared types"
```

---

## Task 2: Add server routes — `POST /internal/history/dates` and `POST /internal/history/date`

**Files:**
- Modify: `packages/server/src/routes/internal.ts` (append two routes)
- Create: `packages/server/src/routes/internal.history.test.ts`

The `internal.ts` file already has a single `app` Hono instance with all routes. Add history routes to the bottom of that file, following the exact same patterns used throughout.

**Step 1: Write failing tests**

Create `packages/server/src/routes/internal.history.test.ts`:

```typescript
import { afterEach, beforeEach, describe, expect, it } from "bun:test";

const { default: app } = await import("../index.js");
const { default: db } = await import("../lib/db.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

function post(path: string, body: unknown) {
  return app.fetch(
    new Request(`http://localhost/internal${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-internal-secret": SECRET },
      body: JSON.stringify(body),
    }),
  );
}

function seedHistory(date: string, songs: unknown[]): void {
  db.prepare("INSERT OR REPLACE INTO history (date, snapshot) VALUES (?1, ?2)").run(
    date,
    JSON.stringify(songs),
  );
}

describe("POST /internal/history/dates", () => {
  const testDate1 = "2024-01-15";
  const testDate2 = "2024-01-14";

  beforeEach(() => {
    seedHistory(testDate1, [
      { id: 1, youtube_id: "abc", title: "Song A", thumbnail_url: null, added_by_name: "Alice", vote_count: 5, created_at: "2024-01-15T10:00:00" },
      { id: 2, youtube_id: "def", title: "Song B", thumbnail_url: null, added_by_name: "Bob", vote_count: 3, created_at: "2024-01-15T11:00:00" },
    ]);
    seedHistory(testDate2, [
      { id: 3, youtube_id: "ghi", title: "Song C", thumbnail_url: null, added_by_name: "Carol", vote_count: 8, created_at: "2024-01-14T10:00:00" },
    ]);
  });

  afterEach(() => {
    db.prepare("DELETE FROM history WHERE date IN (?1, ?2)").run(testDate1, testDate2);
  });

  it("returns dates sorted most recent first", async () => {
    const res = await post("/history/dates", {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: Array<{ date: string; song_count: number; top_song_title: string | null }>;
    };
    expect(body.success).toBe(true);
    // Most recent first
    const dates = body.data.map((d) => d.date);
    expect(dates).toContain(testDate1);
    expect(dates).toContain(testDate2);
    expect(dates.indexOf(testDate1)).toBeLessThan(dates.indexOf(testDate2));
  });

  it("returns correct song_count and top_song_title", async () => {
    const res = await post("/history/dates", {});
    const body = (await res.json()) as {
      success: boolean;
      data: Array<{ date: string; song_count: number; top_song_title: string | null }>;
    };
    const entry1 = body.data.find((d) => d.date === testDate1);
    expect(entry1?.song_count).toBe(2);
    expect(entry1?.top_song_title).toBe("Song A"); // first in snapshot = top by votes
    const entry2 = body.data.find((d) => d.date === testDate2);
    expect(entry2?.song_count).toBe(1);
    expect(entry2?.top_song_title).toBe("Song C");
  });

  it("returns 200 with empty array when no history", async () => {
    db.prepare("DELETE FROM history").run();
    const res = await post("/history/dates", {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: unknown[] };
    expect(body.success).toBe(true);
    expect(body.data).toEqual([]);
  });
});

describe("POST /internal/history/date", () => {
  const testDate = "2024-02-10";

  beforeEach(() => {
    seedHistory(testDate, [
      { id: 10, youtube_id: "zzz", title: "Top Song", thumbnail_url: "https://img.example.com/1.jpg", added_by_name: "Dave", vote_count: 12, created_at: "2024-02-10T09:00:00" },
      { id: 11, youtube_id: "yyy", title: "Second Song", thumbnail_url: null, added_by_name: "Eve", vote_count: 7, created_at: "2024-02-10T10:00:00" },
    ]);
  });

  afterEach(() => {
    db.prepare("DELETE FROM history WHERE date = ?1").run(testDate);
  });

  it("returns snapshot for a valid date", async () => {
    const res = await post("/history/date", { date: testDate });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { date: string; songs: Array<{ rank: number; youtube_id: string; title: string; vote_count: number }> };
    };
    expect(body.success).toBe(true);
    expect(body.data.date).toBe(testDate);
    expect(body.data.songs).toHaveLength(2);
    expect(body.data.songs[0].rank).toBe(1);
    expect(body.data.songs[0].title).toBe("Top Song");
    expect(body.data.songs[0].vote_count).toBe(12);
    expect(body.data.songs[1].rank).toBe(2);
  });

  it("returns 404 when date not found", async () => {
    const res = await post("/history/date", { date: "1999-01-01" });
    expect(res.status).toBe(404);
    const body = (await res.json()) as { success: boolean; error: string };
    expect(body.success).toBe(false);
  });

  it("returns 400 when date is missing", async () => {
    const res = await post("/history/date", {});
    expect(res.status).toBe(400);
  });

  it("returns 400 when date format is invalid", async () => {
    const res = await post("/history/date", { date: "not-a-date" });
    expect(res.status).toBe(400);
  });
});
```

**Step 2: Run tests to verify they fail**

```bash
bun test packages/server/src/routes/internal.history.test.ts
```
Expected: FAIL — routes don't exist yet (404s).

**Step 3: Write minimal implementation**

Add to the bottom of `packages/server/src/routes/internal.ts` (before the final `export default app` statement):

```typescript
// ── History ──────────────────────────────────────────────────────────

type HistorySnapshotRow = {
  id: number;
  youtube_id: string;
  title: string;
  thumbnail_url: string | null;
  added_by_name: string;
  vote_count: number;
  created_at: string;
};

const HISTORY_DATES_LIMIT = 30;

app.post("/history/dates", async (c) => {
  const rows = db
    .prepare(
      `SELECT date, snapshot FROM history ORDER BY date DESC LIMIT ?1`,
    )
    .all(HISTORY_DATES_LIMIT) as { date: string; snapshot: string }[];

  const data: HistoryDate[] = rows.map((row) => {
    const songs = JSON.parse(row.snapshot) as HistorySnapshotRow[];
    return {
      date: row.date,
      song_count: songs.length,
      top_song_title: songs[0]?.title ?? null,
    };
  });

  return c.json({ success: true, data });
});

const historyDateSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
});

app.post("/history/date", async (c) => {
  const [data, err] = await validate(historyDateSchema, c);
  if (!data) return err;

  const row = db
    .prepare("SELECT snapshot FROM history WHERE date = ?1")
    .get(data.date) as { snapshot: string } | null;

  if (!row) {
    return c.json({ success: false, error: "No archive found for that date" }, 404);
  }

  const snapshotRows = JSON.parse(row.snapshot) as HistorySnapshotRow[];
  const songs: HistorySong[] = snapshotRows.map((s, i) => ({
    rank: i + 1,
    youtube_id: s.youtube_id,
    title: s.title,
    thumbnail_url: s.thumbnail_url,
    added_by_name: s.added_by_name,
    vote_count: s.vote_count,
  }));

  return c.json({ success: true, data: { date: data.date, songs } });
});
```

You also need to add the `HistoryDate`, `HistorySong` imports at the top of `internal.ts` (in the existing `import type { ... } from "@music-player/shared"` block):

```typescript
import type {
  // ... existing imports ...
  HistoryDate,
  HistorySong,
  HistorySnapshot,  // not used server-side, but HistoryDate and HistorySong are
} from "@music-player/shared";
```

Note: `HISTORY_DATES_LIMIT = 30` is a new magic number. Add it to `packages/shared/src/constants.ts`:

```typescript
export const HISTORY_DATES_LIMIT = 30;
```

Then import it in `internal.ts`:
```typescript
import { ..., HISTORY_DATES_LIMIT } from "@music-player/shared";
```

**Step 4: Run tests to verify they pass**

```bash
bun test packages/server/src/routes/internal.history.test.ts
```
Expected: all tests PASS.

**Step 5: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```
Expected: no errors.

**Step 6: Commit**

```bash
git add packages/shared/src/constants.ts packages/server/src/routes/internal.ts packages/server/src/routes/internal.history.test.ts
git commit -m "feat(history): add POST /internal/history/dates and /internal/history/date routes"
```

---

## Task 3: Add web server functions

**Files:**
- Create: `packages/web/src/lib/history.ts`

**Step 1: Write server functions**

Create `packages/web/src/lib/history.ts`:

```typescript
import type { HistoryDate, HistorySnapshot } from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

export const fetchHistoryDates = createServerFn({ method: "POST" }).handler(
  async (): Promise<HistoryDate[]> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<HistoryDate[]>("/history/dates", { session_id: sessionId });
  },
);

export const fetchHistorySnapshot = createServerFn({ method: "POST" })
  .inputValidator(z.object({ date: z.string() }))
  .handler(async ({ data }): Promise<HistorySnapshot> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<HistorySnapshot>("/history/date", {
      session_id: sessionId,
      date: data.date,
    });
  });
```

**Step 2: Type-check**

```bash
pnpm -r typecheck
```
Expected: no errors.

**Step 3: Commit**

```bash
git add packages/web/src/lib/history.ts
git commit -m "feat(history): add fetchHistoryDates and fetchHistorySnapshot server functions"
```

---

## Task 4: Add `/history` route page

**Files:**
- Create: `packages/web/src/routes/_app/history.tsx`

TanStack Router auto-generates `routeTree.gen.ts` from the file system — creating the file is enough to register the route. **Never edit `routeTree.gen.ts`.**

**Step 1: Write the route component**

Create `packages/web/src/routes/_app/history.tsx`:

```typescript
import type { HistoryDate, HistorySnapshot } from "@music-player/shared";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Music } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { fetchHistoryDates, fetchHistorySnapshot } from "../../lib/history.js";
import { PagePending } from "../_app.js";

export const Route = createFileRoute("/_app/history")({
  pendingComponent: PagePending,
  loader: () => fetchHistoryDates(),
  component: HistoryPage,
});

// ── Page ─────────────────────────────────────────────────────────────

function HistoryPage(): ReactNode {
  const { data: dates } = useSuspenseQuery({
    queryKey: ["history", "dates"],
    queryFn: () => fetchHistoryDates(),
    staleTime: 60_000,
  });

  const firstDate = dates?.[0]?.date ?? null;
  const [selectedDate, setSelectedDate] = useState<string | null>(firstDate);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="font-jakarta text-[28px] font-bold text-text-primary">History</h1>
        <p className="text-[13px] text-text-secondary">Browse past daily playlists</p>
      </div>
      <div className="flex flex-1 gap-6 overflow-hidden">
        <DateList dates={dates ?? []} selectedDate={selectedDate} onSelect={setSelectedDate} />
        {selectedDate ? (
          <SnapshotPanel date={selectedDate} />
        ) : (
          <EmptyPanel />
        )}
      </div>
    </>
  );
}

// ── Date List ────────────────────────────────────────────────────────

interface DateListProps {
  dates: HistoryDate[];
  selectedDate: string | null;
  onSelect: (date: string) => void;
}

const dateItemVariants: Record<"active" | "inactive", string> = {
  active: "bg-surface-elevated",
  inactive: "hover:bg-surface-hover",
};

function DateList({ dates, selectedDate, onSelect }: DateListProps): ReactNode {
  if (dates.length === 0) {
    return (
      <div className="flex w-64 shrink-0 flex-col rounded-xl bg-surface p-6">
        <h2 className="mb-4 font-jakarta text-lg font-bold text-text-primary">Past Dates</h2>
        <p className="text-sm text-text-muted">No archived playlists yet</p>
      </div>
    );
  }

  return (
    <div className="flex w-64 shrink-0 flex-col overflow-hidden rounded-xl bg-surface p-6">
      <h2 className="mb-4 font-jakarta text-lg font-bold text-text-primary">Past Dates</h2>
      <div className="flex flex-col gap-1 overflow-y-auto">
        {dates.map((entry) => (
          <DateItem
            key={entry.date}
            entry={entry}
            isActive={selectedDate === entry.date}
            onSelect={onSelect}
          />
        ))}
      </div>
    </div>
  );
}

// ── Date Item ────────────────────────────────────────────────────────

interface DateItemProps {
  entry: HistoryDate;
  isActive: boolean;
  onSelect: (date: string) => void;
}

function DateItem({ entry, isActive, onSelect }: DateItemProps): ReactNode {
  const variant = isActive ? "active" : "inactive";
  return (
    <button
      type="button"
      onClick={() => onSelect(entry.date)}
      className={`flex w-full flex-col gap-0.5 rounded-lg px-3 py-2.5 text-left transition-colors ${dateItemVariants[variant]}`}
    >
      <span className="text-sm font-semibold text-text-primary">{entry.date}</span>
      <span className="text-[11px] text-text-secondary">
        {entry.song_count} {entry.song_count === 1 ? "song" : "songs"}
        {entry.top_song_title ? ` · ${entry.top_song_title}` : ""}
      </span>
    </button>
  );
}

// ── Snapshot Panel ───────────────────────────────────────────────────

interface SnapshotPanelProps {
  date: string;
}

function SnapshotPanel({ date }: SnapshotPanelProps): ReactNode {
  const { data: snapshot } = useSuspenseQuery({
    queryKey: ["history", "snapshot", date],
    queryFn: () => fetchHistorySnapshot({ data: { date } }),
    staleTime: Number.POSITIVE_INFINITY,
  });

  if (!snapshot) return null;

  return (
    <div className="flex flex-1 flex-col overflow-hidden rounded-xl bg-surface p-6">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-jakarta text-lg font-bold text-text-primary">{snapshot.date}</h2>
        <span className="text-[13px] text-text-secondary">
          {snapshot.songs.length} {snapshot.songs.length === 1 ? "song" : "songs"}
        </span>
      </div>
      {snapshot.songs.length === 0 ? (
        <p className="py-8 text-center text-sm text-text-muted">No songs archived for this date</p>
      ) : (
        <div className="flex flex-col gap-1.5 overflow-y-auto">
          {snapshot.songs.map((song) => (
            <SongRow key={song.youtube_id} song={song} />
          ))}
        </div>
      )}
    </div>
  );
}

// ── Song Row ─────────────────────────────────────────────────────────

interface SongRowProps {
  song: HistorySnapshot["songs"][number];
}

const RANK_COLORS: Record<number, string> = {
  1: "text-green-accent",
  2: "text-text-secondary",
  3: "text-text-secondary",
};

function SongRow({ song }: SongRowProps): ReactNode {
  const rankColor = RANK_COLORS[song.rank] ?? "text-text-muted";

  return (
    <div className="flex items-center gap-3 rounded-lg bg-surface-elevated px-4 py-2.5">
      <span className={`w-8 font-mono text-base font-bold ${rankColor}`}>#{song.rank}</span>
      {song.thumbnail_url ? (
        <img
          src={song.thumbnail_url}
          alt={song.title}
          className="h-10 w-10 rounded object-cover"
        />
      ) : (
        <div className="flex h-10 w-10 items-center justify-center rounded bg-surface-hover">
          <Music size={16} className="text-text-muted" />
        </div>
      )}
      <div className="flex flex-1 flex-col gap-0.5 overflow-hidden">
        <span className="truncate text-sm font-semibold text-text-primary">{song.title}</span>
        <span className="text-[11px] text-text-secondary">Added by {song.added_by_name}</span>
      </div>
      <div className="flex flex-col items-end gap-0.5">
        <span className="font-mono text-sm font-bold text-text-primary">{song.vote_count}</span>
        <span className="text-[10px] text-text-muted">{song.vote_count === 1 ? "vote" : "votes"}</span>
      </div>
    </div>
  );
}

// ── Empty Panel ──────────────────────────────────────────────────────

function EmptyPanel(): ReactNode {
  return (
    <div className="flex flex-1 items-center justify-center rounded-xl bg-surface">
      <p className="text-sm text-text-muted">Select a date to view the archive</p>
    </div>
  );
}
```

**Step 2: Type-check**

```bash
pnpm -r typecheck
```
Expected: no errors. TanStack Router dev server will auto-regenerate `routeTree.gen.ts` when the dev server is running; typecheck may warn if `routeTree.gen.ts` is stale. Run the dev server briefly (`pnpm dev`) to let it regenerate, then re-run typecheck.

**Step 3: Lint**

```bash
pnpm lint
```
Expected: no errors.

**Step 4: Commit**

```bash
git add packages/web/src/routes/_app/history.tsx packages/web/src/routeTree.gen.ts
git commit -m "feat(history): add /history route page with date list and snapshot view"
```

---

## Task 5: Add History nav item to Sidebar

**Files:**
- Modify: `packages/web/src/components/Sidebar.tsx`

**Step 1: Add History nav item**

In `packages/web/src/components/Sidebar.tsx`, add a History nav item after Leaderboard.

Current imports:
```typescript
import {
  Ban,
  CirclePlus,
  Flag,
  LayoutDashboard,
  ListMusic,
  Puzzle,
  Radio,
  ThumbsUp,
  Trophy,
  Users,
} from "lucide-react";
```

Add `History` to the import:
```typescript
import {
  Ban,
  CirclePlus,
  Flag,
  History,
  LayoutDashboard,
  ListMusic,
  Puzzle,
  Radio,
  ThumbsUp,
  Trophy,
  Users,
} from "lucide-react";
```

Current `NAV_ITEMS`:
```typescript
const NAV_ITEMS: NavItemConfig[] = [
  { icon: LayoutDashboard, label: "Dashboard", to: "/" },
  { icon: ListMusic, label: "Playlist", to: "/playlist" },
  { icon: CirclePlus, label: "Add Song", to: "/add" },
  { icon: ThumbsUp, label: "Voting", to: "/voting" },
  { icon: Trophy, label: "Leaderboard", to: "/leaderboard" },
  { icon: Users, label: "Users", to: "/admin/users", adminOnly: true },
  { icon: Ban, label: "Blacklist", to: "/admin/blacklist", adminOnly: true },
  { icon: Flag, label: "Flagged", to: "/admin/flagged", adminOnly: true },
  { icon: Puzzle, label: "Extension", to: "/admin/extension", adminOnly: true },
];
```

Add History after Leaderboard:
```typescript
const NAV_ITEMS: NavItemConfig[] = [
  { icon: LayoutDashboard, label: "Dashboard", to: "/" },
  { icon: ListMusic, label: "Playlist", to: "/playlist" },
  { icon: CirclePlus, label: "Add Song", to: "/add" },
  { icon: ThumbsUp, label: "Voting", to: "/voting" },
  { icon: Trophy, label: "Leaderboard", to: "/leaderboard" },
  { icon: History, label: "History", to: "/history" },
  { icon: Users, label: "Users", to: "/admin/users", adminOnly: true },
  { icon: Ban, label: "Blacklist", to: "/admin/blacklist", adminOnly: true },
  { icon: Flag, label: "Flagged", to: "/admin/flagged", adminOnly: true },
  { icon: Puzzle, label: "Extension", to: "/admin/extension", adminOnly: true },
];
```

**Step 2: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```
Expected: no errors.

**Step 3: Commit**

```bash
git add packages/web/src/components/Sidebar.tsx
git commit -m "feat(history): add History nav item to sidebar"
```

---

## Acceptance Criteria Verification

After all tasks complete, verify:

- [ ] `bun test packages/server/src/routes/internal.history.test.ts` — all pass
- [ ] `pnpm -r typecheck` — no errors
- [ ] `pnpm lint` — no errors
- [ ] History page lists all archived dates (most recent first)
- [ ] Clicking a date fetches and shows that day's ranked playlist
- [ ] Vote counts are from the snapshot (historical), not recalculated
- [ ] No voting or flagging controls appear on the archive view
- [ ] History nav link appears in sidebar between Leaderboard and admin items

---

## Notes

- The `HISTORY_DATES_LIMIT = 30` constant must be in `packages/shared/src/constants.ts` and imported in `internal.ts` — not hardcoded inline.
- The `/internal/history/dates` endpoint does not require a session — it uses the same `x-internal-secret` middleware as all other internal routes. The server function passes `session_id` for forward compatibility, but the server ignores it.
- The `/history` route is protected by the `/_app` layout's `beforeLoad` auth check — no extra auth needed in the route itself.
- `SnapshotPanel` uses `useSuspenseQuery` — when the selected date changes, React Suspense shows `PagePending` while fetching. This is intentional.
- The snapshot is stored already sorted by vote count, so rank = array index + 1.
