# Flagged Review UI — Enhanced Admin Interface Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Enhance the existing `/admin/flagged` page with expanded flagger details, bulk actions, flag-count/date-range filters, and a YouTube thumbnail preview link — plus two new server endpoints to support them.

**Architecture:** Two new `POST /internal/admin/flagged/detail` and `POST /internal/admin/flagged/bulk-resolve` routes are added to `packages/server/src/routes/internal.ts`. Two new server functions are added to `packages/web/src/lib/admin.ts`. The UI in `packages/web/src/routes/_app/admin/flagged.tsx` is extended with expandable rows, checkboxes, a bulk-action bar, and a filter bar — all built with existing Tailwind design tokens.

**Tech Stack:** Hono + bun:sqlite (server), TanStack Start server functions + React Query + Tailwind v4 (web), Zod (validation), shared types in `@music-player/shared`.

---

## Design Reference

No dedicated `.pen` design file exists for the admin flagged page (it is not in the task-to-design mapping). The existing implementation in `flagged.tsx` uses the project's Tailwind design tokens directly. Implement new UI using the same tokens:

| Token | Usage |
|---|---|
| `bg-surface` | Page-level containers |
| `bg-surface-elevated` | Song rows |
| `bg-surface-hover` | Thumbnail placeholder |
| `text-text-primary` | Headings, song titles |
| `text-text-secondary` | Subheadings, labels |
| `text-text-muted` | Meta info, timestamps |
| `text-red-accent` / `bg-red-accent/10` | Flag badges, Remove buttons |
| `text-green-accent` / `bg-green-accent/10` | Reinstate buttons |
| `font-jakarta` | All headings |
| `rounded-xl` | Outer containers |
| `rounded-lg` | Buttons, inner cards |
| `rounded-full` | Badge pills |

Typography scale: `text-[28px] font-bold` (h1), `text-lg font-bold` (h2), `text-[14px]` (row title), `text-[13px]` (body), `text-[12px]` (meta), `text-[11px]` (badges/pills).

---

## Task 1: New Shared Types

**Files:**
- Modify: `packages/shared/src/types.ts`

Add two new interfaces that the new server endpoints will return.

**Step 1: Add types**

Append to `packages/shared/src/types.ts` after the `ResolveFlaggedResult` interface:

```typescript
export interface FlagDetail {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  reason: string | null;
  created_at: string;
}

export interface BulkResolveResult {
  resolved: number;
  failed: number;
}
```

**Step 2: Type-check**

```bash
pnpm -r typecheck
```
Expected: No errors.

**Step 3: Commit**

```bash
git add packages/shared/src/types.ts
git commit -m "feat(types): add FlagDetail and BulkResolveResult types"
```

---

## Task 2: Server — `POST /internal/admin/flagged/detail`

**Files:**
- Modify: `packages/server/src/routes/internal.ts`
- Create: `packages/server/src/routes/internal.flagged-detail.test.ts`

Returns the list of flaggers (with display_name, avatar_url, reason, created_at) for a given song.

### Step 1: Write the failing test

Create `packages/server/src/routes/internal.flagged-detail.test.ts`:

```typescript
import { describe, expect, it } from "bun:test";

const { default: app } = await import("../index.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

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

describe("POST /internal/admin/flagged/detail", () => {
  it("returns 400 when session_id is missing", async () => {
    const res = await post("/admin/flagged/detail", { song_id: 1 });
    expect(res.status).toBe(400);
  });

  it("returns 400 when song_id is missing", async () => {
    const res = await post("/admin/flagged/detail", { session_id: "00000000-0000-0000-0000-000000000000" });
    expect(res.status).toBe(400);
  });

  it("returns 400 when song_id is not a positive integer", async () => {
    const res = await post("/admin/flagged/detail", {
      session_id: "00000000-0000-0000-0000-000000000000",
      song_id: -1,
    });
    expect(res.status).toBe(400);
  });
});
```

### Step 2: Run test to verify it fails

```bash
bun test packages/server/src/routes/internal.flagged-detail.test.ts
```
Expected: FAIL — route 404 (endpoint does not exist yet).

### Step 3: Add the route to `internal.ts`

In `packages/server/src/routes/internal.ts`, after the existing `// ── Admin flagged routes ──` section (after the `flaggedResolveSchema` block, around line 505), add:

```typescript
// ── Admin flagged detail ──────────────────────────────────────────────

const flaggedDetailSchema = z.object({
  session_id: z.string().uuid(),
  song_id: z.number().int().positive(),
});

app.post("/admin/flagged/detail", (c) => {
  const body = c.get("body");
  const [data, error] = validateBody(flaggedDetailSchema, body, c);
  if (error) return error;

  const rows = db
    .prepare(
      `SELECT
         f.user_id,
         u.display_name,
         u.avatar_url,
         f.reason,
         f.created_at
       FROM flags f
       LEFT JOIN users u ON u.slack_id = f.user_id
       WHERE f.song_id = ?1
       ORDER BY f.created_at ASC`,
    )
    .all(data.song_id) as Array<{
    user_id: string;
    display_name: string | null;
    avatar_url: string | null;
    reason: string | null;
    created_at: string;
  }>;

  const flaggers = rows.map((row) => ({
    user_id: row.user_id,
    display_name: row.display_name ?? row.user_id,
    avatar_url: row.avatar_url,
    reason: row.reason,
    created_at: row.created_at,
  }));

  return c.json({ success: true, data: flaggers });
});
```

Also add `FlagDetail` to the import from `@music-player/shared` at the top of `internal.ts`.

### Step 4: Run test to verify it passes

```bash
bun test packages/server/src/routes/internal.flagged-detail.test.ts
```
Expected: PASS (all 3 tests pass — 400 validation cases).

### Step 5: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```
Expected: No errors.

### Step 6: Commit

```bash
git add packages/server/src/routes/internal.ts packages/server/src/routes/internal.flagged-detail.test.ts
git commit -m "feat(server): add POST /internal/admin/flagged/detail route"
```

---

## Task 3: Server — `POST /internal/admin/flagged/bulk-resolve`

**Files:**
- Modify: `packages/server/src/routes/internal.ts`
- Create: `packages/server/src/routes/internal.flagged-bulk.test.ts`

Resolves multiple flagged songs in a single request (remove or reinstate each).

### Step 1: Write the failing test

Create `packages/server/src/routes/internal.flagged-bulk.test.ts`:

```typescript
import { describe, expect, it } from "bun:test";

const { default: app } = await import("../index.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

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

describe("POST /internal/admin/flagged/bulk-resolve", () => {
  it("returns 400 when session_id is missing", async () => {
    const res = await post("/admin/flagged/bulk-resolve", {
      song_ids: [1, 2],
      action: "remove",
    });
    expect(res.status).toBe(400);
  });

  it("returns 400 when song_ids is missing", async () => {
    const res = await post("/admin/flagged/bulk-resolve", {
      session_id: "00000000-0000-0000-0000-000000000000",
      action: "remove",
    });
    expect(res.status).toBe(400);
  });

  it("returns 400 when song_ids is empty", async () => {
    const res = await post("/admin/flagged/bulk-resolve", {
      session_id: "00000000-0000-0000-0000-000000000000",
      song_ids: [],
      action: "remove",
    });
    expect(res.status).toBe(400);
  });

  it("returns 400 when action is invalid", async () => {
    const res = await post("/admin/flagged/bulk-resolve", {
      session_id: "00000000-0000-0000-0000-000000000000",
      song_ids: [1],
      action: "delete",
    });
    expect(res.status).toBe(400);
  });
});
```

### Step 2: Run test to verify it fails

```bash
bun test packages/server/src/routes/internal.flagged-bulk.test.ts
```
Expected: FAIL — route 404.

### Step 3: Add the route to `internal.ts`

After the `flaggedDetailSchema` block added in Task 2, add:

```typescript
// ── Admin flagged bulk-resolve ────────────────────────────────────────

const flaggedBulkResolveSchema = z.object({
  session_id: z.string().uuid(),
  song_ids: z.array(z.number().int().positive()).min(1),
  action: z.enum(["remove", "reinstate"]),
});

app.post("/admin/flagged/bulk-resolve", (c) => {
  const body = c.get("body");
  const [data, error] = validateBody(flaggedBulkResolveSchema, body, c);
  if (error) return error;

  const user = c.get("user");

  let resolved = 0;
  let failed = 0;

  for (const songId of data.song_ids) {
    const song = db
      .prepare(`SELECT id, youtube_id, title, added_by, status FROM songs WHERE id = ?1`)
      .get(songId) as {
      id: number;
      youtube_id: string;
      title: string;
      added_by: string;
      status: string;
    } | null;

    if (!song || song.status !== "suspended") {
      failed++;
      continue;
    }

    if (data.action === "remove") {
      db.prepare(`UPDATE songs SET status = 'blacklisted' WHERE id = ?1`).run(songId);
      db.prepare(
        `INSERT OR IGNORE INTO blacklisted_songs (youtube_id, title, blocked_by, reason)
         VALUES (?1, ?2, ?3, 'Removed via flagged review')`,
      ).run(song.youtube_id, song.title, user.slack_id);
      awardPoints(
        song.added_by,
        POINTS_SONG_SUSPENDED_CLAWBACK,
        "song_suspended_clawback",
        String(songId),
      );
    } else {
      db.prepare(`UPDATE songs SET status = 'active' WHERE id = ?1`).run(songId);
      db.prepare(`DELETE FROM flags WHERE song_id = ?1`).run(songId);
    }

    resolved++;
  }

  if (data.action === "remove" && resolved > 0) {
    scheduleDebouncedLeaderboardBroadcast();
  }

  return c.json({ success: true, data: { resolved, failed } });
});
```

Also add `BulkResolveResult` to the import from `@music-player/shared` at the top of `internal.ts`.

### Step 4: Run test to verify it passes

```bash
bun test packages/server/src/routes/internal.flagged-bulk.test.ts
```
Expected: PASS (all 4 tests pass).

### Step 5: Run all flagged tests

```bash
bun test packages/server/src/routes/internal.flagged.test.ts
bun test packages/server/src/routes/internal.flagged-detail.test.ts
bun test packages/server/src/routes/internal.flagged-bulk.test.ts
```
Expected: All pass.

### Step 6: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```
Expected: No errors.

### Step 7: Commit

```bash
git add packages/server/src/routes/internal.ts packages/server/src/routes/internal.flagged-bulk.test.ts
git commit -m "feat(server): add POST /internal/admin/flagged/bulk-resolve route"
```

---

## Task 4: Web — Server Functions for New Endpoints

**Files:**
- Modify: `packages/web/src/lib/admin.ts`

Add two new server functions that call the new endpoints.

### Step 1: Add `fetchFlagDetail` and `bulkResolveFlagged` to `admin.ts`

In `packages/web/src/lib/admin.ts`:

1. Add `FlagDetail` and `BulkResolveResult` to the shared import:

```typescript
import type { AdminUserRow, BulkResolveResult, FlagDetail, FlaggedSong, ResolveFlaggedResult } from "@music-player/shared";
```

2. At module scope, add the input schema for bulk resolve:

```typescript
const bulkResolveSchema = z.object({
  song_ids: z.array(z.number()).min(1),
  action: z.enum(["remove", "reinstate"]),
});
```

3. Append the two new server functions after `resolveFlaggedSong`:

```typescript
/**
 * Fetch all flaggers and their reasons for a specific song (admin only).
 */
export const fetchFlagDetail = createServerFn({ method: "POST" })
  .inputValidator(z.object({ song_id: z.number() }))
  .handler(async ({ data }): Promise<FlagDetail[]> => {
    const sessionId = getCookie("session_id");

    if (!sessionId) {
      throw new Error("Not authenticated");
    }

    return forwardToServer<FlagDetail[]>("/admin/flagged/detail", {
      session_id: sessionId,
      song_id: data.song_id,
    });
  });

/**
 * Bulk resolve flagged songs (remove or reinstate) (admin only).
 */
export const bulkResolveFlagged = createServerFn({ method: "POST" })
  .inputValidator(bulkResolveSchema)
  .handler(async ({ data }): Promise<BulkResolveResult> => {
    const sessionId = getCookie("session_id");

    if (!sessionId) {
      throw new Error("Not authenticated");
    }

    return forwardToServer<BulkResolveResult>("/admin/flagged/bulk-resolve", {
      session_id: sessionId,
      ...data,
    });
  });
```

### Step 2: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```
Expected: No errors.

### Step 3: Commit

```bash
git add packages/web/src/lib/admin.ts
git commit -m "feat(web): add fetchFlagDetail and bulkResolveFlagged server functions"
```

---

## Task 5: Web — Enhanced `/admin/flagged` Page

**Files:**
- Modify: `packages/web/src/routes/_app/admin/flagged.tsx`

This is the main UI task. Replace the existing `flagged.tsx` with a fully enhanced version that adds:
- Expandable rows showing flagger list with names, avatars, reasons, timestamps
- Checkbox per row for bulk selection
- Bulk action bar (Remove Selected / Reinstate Selected)
- Filter bar (flag count ≥ N, date range)
- YouTube thumbnail link for preview

### Step 1: Plan the component structure

The new `flagged.tsx` will have these components (top-to-bottom):

1. `AdminNav` — unchanged
2. `FilterBar` — new: `minFlags` number input + `dateFrom`/`dateTo` date inputs
3. `BulkActionBar` — new: shows when `selectedIds.size > 0`, "Remove Selected" / "Reinstate Selected"
4. `FlaggedSongRow` — extended: adds checkbox column, YouTube link on thumbnail, "Show/Hide flaggers" expand button
5. `FlaggerList` — new: renders inside expanded row, shows avatar + name + reason + date per flagger
6. `FlaggedPage` — extended state + queries

### Step 2: Write the new `flagged.tsx`

Replace the entire content of `packages/web/src/routes/_app/admin/flagged.tsx` with:

```typescript
import type { FlagDetail, FlaggedSong } from "@music-player/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { CheckCircle, ChevronDown, ChevronUp, ExternalLink, Flag, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import {
  bulkResolveFlagged,
  fetchFlagDetail,
  fetchFlaggedSongs,
  requireAdmin,
  resolveFlaggedSong,
} from "../../../lib/admin.js";

export const Route = createFileRoute("/_app/admin/flagged")({
  beforeLoad: async ({ context }) => {
    if (!context.user?.is_admin) {
      throw redirect({ to: "/" });
    }

    const result = await requireAdmin();

    if (!result) {
      throw redirect({ to: "/" });
    }
  },
  component: FlaggedPage,
});

// ── Admin Nav ─────────────────────────────────────────────────────────

function AdminNav(): ReactNode {
  return (
    <div className="flex gap-1 rounded-xl bg-surface p-1">
      <Link
        to="/admin/users"
        className="rounded-lg px-4 py-2 text-[13px] font-semibold text-text-secondary hover:text-text-primary"
        activeProps={{ className: "bg-surface-elevated text-text-primary" }}
        activeOptions={{ exact: true }}
      >
        Users
      </Link>
      <Link
        to="/admin/blacklist"
        className="rounded-lg px-4 py-2 text-[13px] font-semibold text-text-secondary hover:text-text-primary"
        activeProps={{ className: "bg-surface-elevated text-text-primary" }}
        activeOptions={{ exact: true }}
      >
        Blacklist
      </Link>
      <Link
        to="/admin/flagged"
        className="rounded-lg px-4 py-2 text-[13px] font-semibold text-text-secondary hover:text-text-primary"
        activeProps={{ className: "bg-surface-elevated text-text-primary" }}
        activeOptions={{ exact: true }}
      >
        Flagged
      </Link>
    </div>
  );
}

// ── Filter Bar ────────────────────────────────────────────────────────

interface FilterBarProps {
  minFlags: number;
  dateFrom: string;
  dateTo: string;
  onMinFlagsChange: (v: number) => void;
  onDateFromChange: (v: string) => void;
  onDateToChange: (v: string) => void;
}

function FilterBar({
  minFlags,
  dateFrom,
  dateTo,
  onMinFlagsChange,
  onDateFromChange,
  onDateToChange,
}: FilterBarProps): ReactNode {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <label className="flex items-center gap-2 text-[13px] text-text-secondary">
        Min flags
        <input
          type="number"
          min={1}
          value={minFlags}
          onChange={(e) => onMinFlagsChange(Math.max(1, Number(e.target.value)))}
          className="w-14 rounded-lg bg-surface-elevated px-2 py-1 text-[13px] text-text-primary outline-none"
        />
      </label>
      <label className="flex items-center gap-2 text-[13px] text-text-secondary">
        From
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => onDateFromChange(e.target.value)}
          className="rounded-lg bg-surface-elevated px-2 py-1 text-[13px] text-text-primary outline-none"
        />
      </label>
      <label className="flex items-center gap-2 text-[13px] text-text-secondary">
        To
        <input
          type="date"
          value={dateTo}
          onChange={(e) => onDateToChange(e.target.value)}
          className="rounded-lg bg-surface-elevated px-2 py-1 text-[13px] text-text-primary outline-none"
        />
      </label>
    </div>
  );
}

// ── Bulk Action Bar ───────────────────────────────────────────────────

interface BulkActionBarProps {
  count: number;
  isPending: boolean;
  onRemove: () => void;
  onReinstate: () => void;
}

function BulkActionBar({ count, isPending, onRemove, onReinstate }: BulkActionBarProps): ReactNode {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-surface-elevated px-4 py-3">
      <span className="flex-1 text-[13px] font-semibold text-text-primary">
        {count} song{count !== 1 ? "s" : ""} selected
      </span>
      <button
        type="button"
        onClick={onReinstate}
        disabled={isPending}
        className="flex items-center gap-1.5 rounded-lg bg-green-accent/10 px-3 py-2 text-[12px] font-semibold text-green-accent hover:bg-green-accent/20 disabled:opacity-50"
      >
        <CheckCircle size={14} />
        Reinstate Selected
      </button>
      <button
        type="button"
        onClick={onRemove}
        disabled={isPending}
        className="flex items-center gap-1.5 rounded-lg bg-red-accent/10 px-3 py-2 text-[12px] font-semibold text-red-accent hover:bg-red-accent/20 disabled:opacity-50"
      >
        <Trash2 size={14} />
        Remove Selected
      </button>
    </div>
  );
}

// ── Flagger List ──────────────────────────────────────────────────────

interface FlaggerListProps {
  songId: number;
}

function FlaggerList({ songId }: FlaggerListProps): ReactNode {
  const { data: flaggers = [], isLoading } = useQuery({
    queryKey: ["admin-flag-detail", songId],
    queryFn: () => fetchFlagDetail({ data: { song_id: songId } }),
  });

  if (isLoading) {
    return (
      <div className="ml-24 py-2 text-[12px] text-text-muted">Loading flaggers...</div>
    );
  }

  if (flaggers.length === 0) {
    return (
      <div className="ml-24 py-2 text-[12px] text-text-muted">No flaggers found.</div>
    );
  }

  function formatDateTime(iso: string): string {
    const d = new Date(iso);
    return d.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  }

  return (
    <div className="ml-24 flex flex-col gap-2 pt-1 pb-2">
      {flaggers.map((flagger: FlagDetail) => (
        <div
          key={flagger.user_id}
          className="flex items-start gap-3 rounded-lg bg-surface px-3 py-2"
        >
          {flagger.avatar_url ? (
            <img
              src={flagger.avatar_url}
              alt={flagger.display_name}
              className="h-6 w-6 shrink-0 rounded-full object-cover"
            />
          ) : (
            <div className="h-6 w-6 shrink-0 rounded-full bg-surface-hover" />
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex items-center gap-2">
              <span className="text-[12px] font-semibold text-text-primary">
                @{flagger.display_name}
              </span>
              <span className="text-[11px] text-text-muted">{formatDateTime(flagger.created_at)}</span>
            </div>
            {flagger.reason ? (
              <span className="text-[12px] text-text-secondary">{flagger.reason}</span>
            ) : (
              <span className="text-[11px] italic text-text-muted">No reason provided</span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Flagged Song Row ──────────────────────────────────────────────────

interface FlaggedSongRowProps {
  song: FlaggedSong;
  isSelected: boolean;
  onToggleSelect: (songId: number) => void;
  onRemove: (songId: number) => void;
  onReinstate: (songId: number) => void;
  isPendingRemove: boolean;
  isPendingReinstate: boolean;
}

function FlaggedSongRow({
  song,
  isSelected,
  onToggleSelect,
  onRemove,
  onReinstate,
  isPendingRemove,
  isPendingReinstate,
}: FlaggedSongRowProps): ReactNode {
  const [expanded, setExpanded] = useState(false);
  const isPending = isPendingRemove || isPendingReinstate;

  const reasons = song.flag_reasons
    ? song.flag_reasons
        .split(",")
        .map((r) => r.trim())
        .filter(Boolean)
    : [];

  function formatDate(iso: string): string {
    const d = new Date(iso);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }

  const youtubeUrl = `https://www.youtube.com/watch?v=${song.youtube_id}`;

  return (
    <div className="flex flex-col rounded-lg bg-surface-elevated">
      <div className="flex items-start gap-4 px-4 py-3">
        {/* Checkbox */}
        <input
          type="checkbox"
          checked={isSelected}
          onChange={() => onToggleSelect(song.id)}
          className="mt-1 h-4 w-4 shrink-0 accent-red-accent"
          aria-label={`Select ${song.title}`}
        />

        {/* Thumbnail with YouTube link */}
        <a
          href={youtubeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="group relative h-12 w-20 shrink-0 overflow-hidden rounded-md bg-surface-hover"
          aria-label={`Watch ${song.title} on YouTube`}
        >
          {song.thumbnail_url ? (
            <img
              src={song.thumbnail_url}
              alt={song.title}
              className="h-full w-full object-cover"
            />
          ) : null}
          <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
            <ExternalLink size={14} className="text-white" />
          </div>
        </a>

        {/* Info */}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="truncate text-[14px] font-semibold text-text-primary">{song.title}</span>
          <div className="flex items-center gap-3 text-[12px] text-text-muted">
            <span>Added by @{song.added_by_name}</span>
            <span>·</span>
            <span className="flex items-center gap-1 text-red-accent">
              <Flag size={11} />
              {song.flag_count} flag{song.flag_count !== 1 ? "s" : ""}
            </span>
            <span>·</span>
            <span>{formatDate(song.created_at)}</span>
          </div>
          {reasons.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {reasons.slice(0, 3).map((reason, i) => (
                <span
                  // biome-ignore lint/suspicious/noArrayIndexKey: static list
                  key={i}
                  className="rounded-full bg-red-accent/10 px-2 py-0.5 text-[11px] text-red-accent"
                >
                  {reason}
                </span>
              ))}
              {reasons.length > 3 && (
                <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] text-text-muted">
                  +{reasons.length - 3} more
                </span>
              )}
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="flex items-center gap-1 rounded-lg bg-surface px-2 py-1.5 text-[12px] text-text-secondary hover:text-text-primary"
            aria-label={expanded ? "Hide flaggers" : "Show flaggers"}
          >
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            {expanded ? "Hide" : "Flaggers"}
          </button>
          <button
            type="button"
            onClick={() => onReinstate(song.id)}
            disabled={isPending}
            className="flex items-center gap-1.5 rounded-lg bg-green-accent/10 px-3 py-2 text-[12px] font-semibold text-green-accent hover:bg-green-accent/20 disabled:opacity-50"
          >
            <CheckCircle size={14} />
            {isPendingReinstate ? "Reinstating..." : "Reinstate"}
          </button>
          <button
            type="button"
            onClick={() => onRemove(song.id)}
            disabled={isPending}
            className="flex items-center gap-1.5 rounded-lg bg-red-accent/10 px-3 py-2 text-[12px] font-semibold text-red-accent hover:bg-red-accent/20 disabled:opacity-50"
          >
            <Trash2 size={14} />
            {isPendingRemove ? "Removing..." : "Remove Permanently"}
          </button>
        </div>
      </div>

      {/* Expanded flagger list */}
      {expanded && <FlaggerList songId={song.id} />}
    </div>
  );
}

// ── Helpers ────────────────────────────────────────────────────────────

function applyFilters(
  songs: FlaggedSong[],
  minFlags: number,
  dateFrom: string,
  dateTo: string,
): FlaggedSong[] {
  return songs.filter((song) => {
    if (song.flag_count < minFlags) return false;
    if (dateFrom && song.created_at < dateFrom) return false;
    if (dateTo && song.created_at > `${dateTo}T23:59:59`) return false;
    return true;
  });
}

// ── Main Page ─────────────────────────────────────────────────────────

function FlaggedPage(): ReactNode {
  const queryClient = useQueryClient();

  // Single-row pending state
  const [pendingRemoveId, setPendingRemoveId] = useState<number | null>(null);
  const [pendingReinstateId, setPendingReinstateId] = useState<number | null>(null);

  // Bulk selection
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [isBulkPending, setIsBulkPending] = useState(false);

  // Filters
  const [minFlags, setMinFlags] = useState(1);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const { data: flaggedSongs = [] } = useQuery({
    queryKey: ["admin-flagged-songs"],
    queryFn: () => fetchFlaggedSongs(),
  });

  const filtered = applyFilters(flaggedSongs, minFlags, dateFrom, dateTo);

  // Single-row mutations
  const removeMutation = useMutation({
    mutationFn: (songId: number) =>
      resolveFlaggedSong({ data: { song_id: songId, action: "remove" } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-flagged-songs"] });
    },
    onError: (err: Error) => {
      console.error("Failed to remove song:", err);
    },
    onSettled: () => {
      setPendingRemoveId(null);
    },
  });

  const reinstateMutation = useMutation({
    mutationFn: (songId: number) =>
      resolveFlaggedSong({ data: { song_id: songId, action: "reinstate" } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-flagged-songs"] });
    },
    onError: (err: Error) => {
      console.error("Failed to reinstate song:", err);
    },
    onSettled: () => {
      setPendingReinstateId(null);
    },
  });

  // Bulk mutations
  const bulkMutation = useMutation({
    mutationFn: ({ song_ids, action }: { song_ids: number[]; action: "remove" | "reinstate" }) =>
      bulkResolveFlagged({ data: { song_ids, action } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-flagged-songs"] });
      setSelectedIds(new Set());
    },
    onError: (err: Error) => {
      console.error("Bulk action failed:", err);
    },
    onSettled: () => {
      setIsBulkPending(false);
    },
  });

  function handleRemove(songId: number): void {
    setPendingRemoveId(songId);
    removeMutation.mutate(songId);
  }

  function handleReinstate(songId: number): void {
    setPendingReinstateId(songId);
    reinstateMutation.mutate(songId);
  }

  function handleToggleSelect(songId: number): void {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(songId)) {
        next.delete(songId);
      } else {
        next.add(songId);
      }
      return next;
    });
  }

  function handleBulkAction(action: "remove" | "reinstate"): void {
    const song_ids = Array.from(selectedIds);
    setIsBulkPending(true);
    bulkMutation.mutate({ song_ids, action });
  }

  return (
    <>
      <AdminNav />

      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="font-jakarta text-[28px] font-bold text-text-primary">Flagged Songs</h1>
          <p className="text-[13px] text-text-secondary">
            Review songs that have been flagged by users
          </p>
        </div>
        <span className="rounded-full bg-red-accent/10 px-3 py-1.5 text-[13px] font-semibold text-red-accent">
          {filtered.length} pending
        </span>
      </div>

      {/* Flagged songs list */}
      <div className="flex flex-1 flex-col gap-3 overflow-hidden rounded-xl bg-surface p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-jakarta text-lg font-bold text-text-primary">Suspended Songs</h2>
          <FilterBar
            minFlags={minFlags}
            dateFrom={dateFrom}
            dateTo={dateTo}
            onMinFlagsChange={setMinFlags}
            onDateFromChange={setDateFrom}
            onDateToChange={setDateTo}
          />
        </div>

        {selectedIds.size > 0 && (
          <BulkActionBar
            count={selectedIds.size}
            isPending={isBulkPending}
            onRemove={() => handleBulkAction("remove")}
            onReinstate={() => handleBulkAction("reinstate")}
          />
        )}

        <div className="flex flex-col gap-1.5 overflow-y-auto">
          {filtered.length === 0 && (
            <p className="text-[13px] text-text-muted">
              No songs match the current filters.
            </p>
          )}
          {filtered.map((song) => (
            <FlaggedSongRow
              key={song.id}
              song={song}
              isSelected={selectedIds.has(song.id)}
              onToggleSelect={handleToggleSelect}
              onRemove={handleRemove}
              onReinstate={handleReinstate}
              isPendingRemove={pendingRemoveId === song.id}
              isPendingReinstate={pendingReinstateId === song.id}
            />
          ))}
        </div>
      </div>
    </>
  );
}
```

### Step 3: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```
Expected: No errors. Fix any lint issues with `pnpm lint:fix`.

### Step 4: Commit

```bash
git add packages/web/src/routes/_app/admin/flagged.tsx
git commit -m "feat(web): enhance admin flagged page with expandable rows, bulk actions, and filters"
```

---

## Task 6: Final Verification

**Step 1: Run all flagged-related tests**

```bash
bun test packages/server/src/routes/internal.flagged.test.ts
bun test packages/server/src/routes/internal.flagged-detail.test.ts
bun test packages/server/src/routes/internal.flagged-bulk.test.ts
```
Expected: All tests pass.

**Step 2: Full type-check**

```bash
pnpm -r typecheck
```
Expected: No errors.

**Step 3: Full lint**

```bash
pnpm -r lint
```
Expected: No errors.

**Step 4: Manual smoke test (optional if server running)**

```bash
pnpm dev
```
Navigate to `http://localhost:3000/admin/flagged` and verify:
- [ ] Filter bar appears at top of the songs section
- [ ] Min flags filter works (songs with fewer flags than threshold are hidden)
- [ ] Date range filter works
- [ ] Each song row has a checkbox on the left
- [ ] Thumbnail links to YouTube in a new tab (hover shows link icon)
- [ ] "Flaggers" button expands the row and shows a list of flaggers with avatar, name, reason, timestamp
- [ ] "Hide" button collapses the row
- [ ] Selecting one or more checkboxes shows the bulk action bar
- [ ] "Remove Selected" / "Reinstate Selected" operate on all selected songs
- [ ] Single-row "Remove Permanently" / "Reinstate" still work independently

**Step 5: Final commit**

```bash
git add -A
git commit -m "chore: final verification of flagged review UI enhancements"
```

---

## Acceptance Criteria Checklist

- [ ] Expanded row shows all flaggers with display_name, avatar, reason, timestamp
- [ ] Bulk select and resolve works for multiple songs via `POST /internal/admin/flagged/bulk-resolve`
- [ ] Filter by flag count (min flags) works client-side
- [ ] Date range filter works client-side
- [ ] YouTube thumbnail is clickable and links to `youtube.com/watch?v=<id>` in new tab
- [ ] `pnpm -r typecheck` passes with zero errors
- [ ] `pnpm -r lint` passes with zero errors
- [ ] All new server tests pass
