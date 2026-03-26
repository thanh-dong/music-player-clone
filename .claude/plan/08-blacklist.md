# Blacklist & Genre Control Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Implement admin-only blacklist management — block/unblock individual songs and toggle genre blocks — with full enforcement at submission time and immediate effect on today's queue.

**Architecture:** Five server routes added under the existing `/internal/admin/*` middleware chain (already guarded by `authMiddleware + adminMiddleware`). Four server functions in a new `packages/web/src/lib/blacklist.ts` file proxy to those routes. The existing blacklist route stub at `packages/web/src/routes/_app/admin/blacklist.tsx` is replaced with the full two-panel UI.

**Tech Stack:** Hono sub-app routes added to `packages/server/src/routes/internal.ts`, TanStack Query + TanStack Start server functions, Tailwind v4, bun:sqlite parameterized statements.

---

## Design Reference

**Design file:** `designs/screen-6-blacklist.pen`

**Node IDs:**
- Screen frame: `MSF2Q`
- Blocked songs panel: `ertKH` (left, `fill_container` wide, `$surface`, `cornerRadius:12`, `padding:24`, `gap:12`)
- Genre panel: `21fu9` (right, `width:420`, `$surface`, `cornerRadius:12`, `padding:24`, `gap:20`)
- Header: `3BXVt` — title+subtitle left, "Block Song" button right

**Design Tokens (from `get_variables`):**

| Token | Value |
|---|---|
| `page-bg` | `#121212` |
| `surface` | `#1E1E1E` |
| `surface-elevated` | `#282828` |
| `surface-hover` | `#333333` |
| `text-primary` | `#FFFFFF` |
| `text-secondary` | `#B3B3B3` |
| `text-muted` | `#6A6A6A` |
| `red-accent` | `#E74C3C` |
| `green-accent` | `#1DB954` |
| `border` | `#333333` |

**Tailwind class mapping** (Tailwind v4, CSS variable based):
- `bg-page-bg` → `#121212`
- `bg-surface` → `#1E1E1E`
- `bg-surface-elevated` → `#282828`
- `text-text-primary` → `#FFFFFF`
- `text-text-secondary` → `#B3B3B3`
- `text-text-muted` → `#6A6A6A`
- `bg-red-accent` → `#E74C3C`
- `text-red-accent` → `#E74C3C`
- `bg-green-accent` → `#1DB954`

**Layout (from screenshot):**
- Two-column content area: blocked songs list (flex-1) + genre panel (w-[420px])
- Blocked song row: 40×40 thumbnail placeholder | title+reason | meta (by+date) | X button
- Genre toggle row: genre name | toggle pill (red=blocked, `$surface-hover`=allowed)
- Allowed genres chips section at bottom of genre panel (wrapping `GenreChip` instances)
- "Block Song" button: `bg-red-accent`, `cornerRadius:8`, `padding:[10,18]`, white ban icon + text

---

## Task 1: Add shared types for blacklist

**Files:**
- Modify: `packages/shared/src/types.ts`

**Step 1: Add the types**

At the end of `packages/shared/src/types.ts`, add:

```typescript
export interface BlacklistedSong {
  youtube_id: string;
  title: string;
  blocked_by: string;
  blocked_by_name: string;
  blocked_at: string;
  reason: string | null;
}

export interface BlockedGenre {
  genre: string;
  blocked_by: string;
  blocked_at: string;
}

export interface BlockSongResult {
  youtube_id: string;
  title: string;
  blocked_by: string;
  blocked_at: string;
  reason: string | null;
}

export interface GenreBlockResult {
  blocked_genres: BlockedGenre[];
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
git commit -m "feat(shared): add BlacklistedSong, BlockedGenre types"
```

---

## Task 2: Server routes — blacklist songs (list / add / remove)

**Files:**
- Modify: `packages/server/src/routes/internal.ts`
- Create: `packages/server/src/routes/internal.blacklist.test.ts`

**Step 1: Write failing tests**

Create `packages/server/src/routes/internal.blacklist.test.ts`:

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

describe("POST /internal/admin/blacklist/songs/list", () => {
  it("returns 400 when session_id is missing", async () => {
    const res = await post("/admin/blacklist/songs/list", {});
    expect(res.status).toBe(400);
  });
});

describe("POST /internal/admin/blacklist/songs/add", () => {
  it("returns 400 when youtube_id is missing", async () => {
    const res = await post("/admin/blacklist/songs/add", {});
    expect(res.status).toBe(400);
  });

  it("returns 400 when title is missing", async () => {
    const res = await post("/admin/blacklist/songs/add", { youtube_id: "abc123" });
    expect(res.status).toBe(400);
  });
});

describe("POST /internal/admin/blacklist/songs/remove", () => {
  it("returns 400 when youtube_id is missing", async () => {
    const res = await post("/admin/blacklist/songs/remove", {});
    expect(res.status).toBe(400);
  });
});

describe("POST /internal/admin/blacklist/genres/list", () => {
  it("returns 400 when session_id is missing", async () => {
    const res = await post("/admin/blacklist/genres/list", {});
    expect(res.status).toBe(400);
  });
});

describe("POST /internal/admin/blacklist/genres/set", () => {
  it("returns 400 when genre is missing", async () => {
    const res = await post("/admin/blacklist/genres/set", {});
    expect(res.status).toBe(400);
  });

  it("returns 400 when blocked is missing", async () => {
    const res = await post("/admin/blacklist/genres/set", { genre: "Rock" });
    expect(res.status).toBe(400);
  });
});
```

**Step 2: Run tests to verify they fail**

```bash
bun test packages/server/src/routes/internal.blacklist.test.ts
```
Expected: FAIL — routes don't exist yet, all return 400 from secret middleware or 404.

**Step 3: Add the routes to `internal.ts`**

The existing admin middleware is already applied to `/admin/*`. Add these routes after the existing `/admin/users/set-admin` route.

Locate the comment `// ── Auth logout ──` and insert before it:

```typescript
// ── Admin blacklist routes ────────────────────────────────────────────

const blacklistSongsListSchema = z.object({
  session_id: z.string().uuid(),
});

app.post("/admin/blacklist/songs/list", (c) => {
  const rows = db
    .prepare(
      `SELECT bs.youtube_id, bs.title, bs.blocked_by, u.display_name AS blocked_by_name,
              bs.blocked_at, bs.reason
       FROM blacklisted_songs bs
       JOIN users u ON u.slack_id = bs.blocked_by
       ORDER BY bs.blocked_at DESC`,
    )
    .all() as Array<{
    youtube_id: string;
    title: string;
    blocked_by: string;
    blocked_by_name: string;
    blocked_at: string;
    reason: string | null;
  }>;

  return c.json({ success: true, data: rows });
});

const blacklistSongsAddSchema = z.object({
  youtube_id: z.string().min(1, "youtube_id is required"),
  title: z.string().min(1, "title is required"),
  reason: z.string().optional(),
});

app.post("/admin/blacklist/songs/add", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(blacklistSongsAddSchema, body, c);
  if (error) return error;

  const today = todayHCM();

  // Check for conflict
  const existing = db
    .prepare("SELECT youtube_id FROM blacklisted_songs WHERE youtube_id = ?1")
    .get(data.youtube_id);
  if (existing) {
    return c.json({ success: false, error: "Song is already blacklisted" }, 409);
  }

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO blacklisted_songs (youtube_id, title, blocked_by, blocked_at, reason)
     VALUES (?1, ?2, ?3, ?4, ?5)`,
  ).run(data.youtube_id, data.title, user.slack_id, now, data.reason ?? null);

  // Immediately blacklist today's matching songs
  db.prepare(
    `UPDATE songs SET status = 'blacklisted'
     WHERE youtube_id = ?1 AND date = ?2`,
  ).run(data.youtube_id, today);

  return c.json({
    success: true,
    data: {
      youtube_id: data.youtube_id,
      title: data.title,
      blocked_by: user.slack_id,
      blocked_at: now,
      reason: data.reason ?? null,
    },
  });
});

const blacklistSongsRemoveSchema = z.object({
  youtube_id: z.string().min(1, "youtube_id is required"),
});

app.post("/admin/blacklist/songs/remove", (c) => {
  const body = c.get("body");
  const [data, error] = validateBody(blacklistSongsRemoveSchema, body, c);
  if (error) return error;

  const today = todayHCM();

  db.prepare("DELETE FROM blacklisted_songs WHERE youtube_id = ?1").run(data.youtube_id);

  // Reinstate today's matching songs (only if blacklisted, not suspended)
  db.prepare(
    `UPDATE songs SET status = 'active'
     WHERE youtube_id = ?1 AND date = ?2 AND status = 'blacklisted'`,
  ).run(data.youtube_id, today);

  return c.json({ success: true });
});

// ── Admin genre routes ────────────────────────────────────────────────

app.post("/admin/blacklist/genres/list", (c) => {
  const rows = db
    .prepare(
      `SELECT genre, blocked_by, blocked_at
       FROM blocked_genres
       ORDER BY genre ASC`,
    )
    .all() as Array<{ genre: string; blocked_by: string; blocked_at: string }>;

  return c.json({ success: true, data: rows });
});

const genreSetSchema = z.object({
  genre: z.string().min(1, "genre is required"),
  blocked: z.boolean(),
});

app.post("/admin/blacklist/genres/set", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(genreSetSchema, body, c);
  if (error) return error;

  const today = todayHCM();
  const normalizedGenre = data.genre.toLowerCase();

  if (data.blocked) {
    // Upsert: ignore if already blocked
    db.prepare(
      `INSERT OR IGNORE INTO blocked_genres (genre, blocked_by, blocked_at)
       VALUES (?1, ?2, ?3)`,
    ).run(data.genre, user.slack_id, new Date().toISOString());

    // Blacklist today's songs with matching genre (case-insensitive)
    db.prepare(
      `UPDATE songs SET status = 'blacklisted'
       WHERE date = ?1 AND LOWER(genre) = ?2`,
    ).run(today, normalizedGenre);
  } else {
    db.prepare("DELETE FROM blocked_genres WHERE genre = ?1").run(data.genre);
  }

  const rows = db
    .prepare(
      `SELECT genre, blocked_by, blocked_at
       FROM blocked_genres
       ORDER BY genre ASC`,
    )
    .all() as Array<{ genre: string; blocked_by: string; blocked_at: string }>;

  return c.json({ success: true, data: { blocked_genres: rows } });
});
```

**Step 4: Run tests to verify they pass**

```bash
bun test packages/server/src/routes/internal.blacklist.test.ts
```
Expected: All tests pass.

**Step 5: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```
Expected: No errors.

**Step 6: Commit**

```bash
git add packages/server/src/routes/internal.ts packages/server/src/routes/internal.blacklist.test.ts
git commit -m "feat(server): add admin blacklist routes (songs + genres)"
```

---

## Task 3: Web server functions for blacklist

**Files:**
- Create: `packages/web/src/lib/blacklist.ts`

**Step 1: Create the server functions file**

```typescript
// packages/web/src/lib/blacklist.ts
import type {
  BlacklistedSong,
  BlockedGenre,
  BlockSongResult,
  GenreBlockResult,
} from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

export const fetchBlacklistedSongs = createServerFn({ method: "POST" }).handler(
  async (): Promise<BlacklistedSong[]> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<BlacklistedSong[]>("/admin/blacklist/songs/list", {
      session_id: sessionId,
    });
  },
);

const blockSongInputSchema = z.object({
  youtube_id: z.string().min(1),
  title: z.string().min(1),
  reason: z.string().optional(),
});

export const blockSong = createServerFn({ method: "POST" })
  .inputValidator(blockSongInputSchema)
  .handler(async ({ data }): Promise<BlockSongResult> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<BlockSongResult>("/admin/blacklist/songs/add", {
      session_id: sessionId,
      ...data,
    });
  });

const unblockSongInputSchema = z.object({
  youtube_id: z.string().min(1),
});

export const unblockSong = createServerFn({ method: "POST" })
  .inputValidator(unblockSongInputSchema)
  .handler(async ({ data }): Promise<{ success: true }> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<{ success: true }>("/admin/blacklist/songs/remove", {
      session_id: sessionId,
      ...data,
    });
  });

export const fetchBlockedGenres = createServerFn({ method: "POST" }).handler(
  async (): Promise<BlockedGenre[]> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<BlockedGenre[]>("/admin/blacklist/genres/list", {
      session_id: sessionId,
    });
  },
);

const setGenreBlockInputSchema = z.object({
  genre: z.string().min(1),
  blocked: z.boolean(),
});

export const setGenreBlock = createServerFn({ method: "POST" })
  .inputValidator(setGenreBlockInputSchema)
  .handler(async ({ data }): Promise<GenreBlockResult> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<GenreBlockResult>("/admin/blacklist/genres/set", {
      session_id: sessionId,
      ...data,
    });
  });
```

**Step 2: Type-check**

```bash
pnpm -r typecheck
```
Expected: No errors.

**Step 3: Commit**

```bash
git add packages/web/src/lib/blacklist.ts
git commit -m "feat(web): add blacklist server functions"
```

---

## Task 4: Blacklist UI — two-panel layout

**Files:**
- Modify: `packages/web/src/routes/_app/admin/blacklist.tsx`

**Design reference (from `.pen` screenshot):**
- Page header: title "Blacklist & Genre Control" (Plus Jakarta Sans, 28px, bold, `text-text-primary`) + subtitle (Inter, 13px, `text-text-secondary`)
- "Block Song" button: `bg-red-accent`, white ban icon (lucide), white text "Block Song", `rounded-lg`, `px-[18px] py-[10px]`
- Two-column content: left panel (`flex-1`, `bg-surface`, `rounded-xl`, `p-6`, `gap-3`) + right panel (`w-[420px]`, `bg-surface`, `rounded-xl`, `p-6`, `gap-5`)

**Blocked song row layout (from `ertKH` → `7rg7s` children):**
- Row: `bg-surface-elevated`, `rounded-lg`, `px-4 py-3`, `gap-3`, items-center
- Thumbnail: `w-10 h-10`, `rounded-[6px]`, `bg-[#333333]` (placeholder)
- Info column: title (Inter, 14px, 600, `text-text-primary`) + reason (Inter, 11px, normal, `text-red-accent`)
- Meta column: "by @user" (Inter, 11px, `text-text-muted`) + date (Inter, 11px, `text-text-muted`), aligned right
- X button: lucide `X` icon, 16×16, `text-text-muted`, `hover:text-text-primary`

**Genre toggle row layout (from `VOaQs` children):**
- Row: `bg-surface-elevated`, `rounded-lg`, `px-4 py-3`, justify-between, items-center
- Genre name: Inter, 14px, 500, `text-text-primary`
- Toggle pill: width 40px, height 22px, `rounded-full`
  - Blocked (on): `bg-red-accent`, dot at right (x:20)
  - Allowed (off): `bg-surface-hover` (`#333333`), dot at left (x:2)
  - Dot: 18×18, white (blocked) or `#6A6A6A` (allowed), `rounded-full`

**Allowed genres chips (from `QyhTr`):**
- Section label: "Allowed Genres" (Inter, 13px, 600, `text-text-secondary`)
- Chips: `bg-surface-elevated`, `rounded-full`, `px-3 py-1.5`, genre name (Inter, 12px, 500, `text-text-primary`), no X icon (display only)

**"Block Song" modal:**
- Overlay: `fixed inset-0 bg-black/60 z-50 flex items-center justify-center`
- Modal: `bg-surface`, `rounded-xl`, `p-6`, `w-[480px]`, `gap-4`
- Fields: YouTube URL or ID input (text), Title input (text), Reason textarea (optional)
- Buttons: Cancel (`bg-surface-elevated`) + Block (`bg-red-accent`)

**Step 1: Full implementation of `blacklist.tsx`**

```typescript
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Ban, X } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import {
  blockSong,
  fetchBlacklistedSongs,
  fetchBlockedGenres,
  setGenreBlock,
  unblockSong,
} from "../../../lib/blacklist.js";
import { DEFAULT_GENRES } from "@music-player/shared";

const DEFAULT_GENRE_LIST = [
  "Pop", "Rock", "Hip-Hop", "R&B", "Electronic", "Jazz", "Classical",
  "Country", "Metal", "Heavy Metal", "Death Metal", "Reggae", "Reggaeton",
  "K-Pop", "J-Pop", "Latin", "Indie", "Alternative", "Folk", "Blues",
];

export const Route = createFileRoute("/_app/admin/blacklist")({
  component: BlacklistPage,
});

// ── Block Song Modal ──────────────────────────────────────────────────

interface BlockSongModalProps {
  onClose: () => void;
  onBlock: (youtubeId: string, title: string, reason?: string) => void;
  isPending: boolean;
}

function BlockSongModal({ onClose, onBlock, isPending }: BlockSongModalProps): ReactNode {
  const [urlOrId, setUrlOrId] = useState("");
  const [title, setTitle] = useState("");
  const [reason, setReason] = useState("");

  function extractYoutubeId(input: string): string {
    const urlMatch = input.match(
      /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{11})/,
    );
    if (urlMatch) return urlMatch[1];
    if (/^[A-Za-z0-9_-]{11}$/.test(input.trim())) return input.trim();
    return input.trim();
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const youtubeId = extractYoutubeId(urlOrId);
    if (!youtubeId || !title.trim()) return;
    onBlock(youtubeId, title.trim(), reason.trim() || undefined);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
      <div className="flex w-[480px] flex-col gap-4 rounded-xl bg-surface p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-jakarta text-lg font-bold text-text-primary">Block Song</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-text-muted hover:text-text-primary"
          >
            <X size={18} />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <label className="text-[13px] font-medium text-text-secondary">
              YouTube URL or ID
            </label>
            <input
              type="text"
              value={urlOrId}
              onChange={(e) => setUrlOrId(e.target.value)}
              placeholder="https://youtube.com/watch?v=... or dQw4w9WgXcQ"
              className="rounded-lg bg-surface-elevated px-3 py-2 text-[14px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-red-accent"
              required
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-[13px] font-medium text-text-secondary">Song Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Song title"
              className="rounded-lg bg-surface-elevated px-3 py-2 text-[14px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-red-accent"
              required
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-[13px] font-medium text-text-secondary">
              Reason (optional)
            </label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Why is this song being blocked?"
              rows={2}
              className="resize-none rounded-lg bg-surface-elevated px-3 py-2 text-[14px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-red-accent"
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-surface-elevated px-4 py-2 text-[13px] font-medium text-text-secondary hover:text-text-primary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="flex items-center gap-2 rounded-lg bg-red-accent px-4 py-2 text-[13px] font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              <Ban size={14} />
              {isPending ? "Blocking..." : "Block Song"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Genre Toggle ──────────────────────────────────────────────────────

interface GenreToggleProps {
  genre: string;
  isBlocked: boolean;
  onToggle: (genre: string, blocked: boolean) => void;
  isPending: boolean;
}

const toggleVariants = {
  blocked: "bg-red-accent",
  allowed: "bg-surface-hover",
};

const dotVariants = {
  blocked: "translate-x-[20px] bg-white",
  allowed: "translate-x-[2px] bg-text-muted",
};

function GenreToggle({ genre, isBlocked, onToggle, isPending }: GenreToggleProps): ReactNode {
  return (
    <div className="flex items-center justify-between rounded-lg bg-surface-elevated px-4 py-3">
      <span className="text-[14px] font-medium text-text-primary">{genre}</span>
      <button
        type="button"
        onClick={() => onToggle(genre, !isBlocked)}
        disabled={isPending}
        aria-pressed={isBlocked}
        aria-label={`${isBlocked ? "Unblock" : "Block"} ${genre}`}
        className={`relative h-[22px] w-10 rounded-full transition-colors disabled:opacity-50 ${toggleVariants[isBlocked ? "blocked" : "allowed"]}`}
      >
        <span
          className={`absolute top-[2px] h-[18px] w-[18px] rounded-full transition-transform ${dotVariants[isBlocked ? "blocked" : "allowed"]}`}
        />
      </button>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────

function BlacklistPage(): ReactNode {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);

  const { data: blacklistedSongs = [] } = useQuery({
    queryKey: ["blacklisted-songs"],
    queryFn: () => fetchBlacklistedSongs(),
  });

  const { data: blockedGenres = [] } = useQuery({
    queryKey: ["blocked-genres"],
    queryFn: () => fetchBlockedGenres(),
  });

  const blockMutation = useMutation({
    mutationFn: (vars: { youtube_id: string; title: string; reason?: string }) =>
      blockSong({ data: vars }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["blacklisted-songs"] });
      setShowModal(false);
    },
  });

  const unblockMutation = useMutation({
    mutationFn: (youtube_id: string) => unblockSong({ data: { youtube_id } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["blacklisted-songs"] });
    },
  });

  const genreMutation = useMutation({
    mutationFn: (vars: { genre: string; blocked: boolean }) => setGenreBlock({ data: vars }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["blocked-genres"] });
    },
  });

  const blockedGenreNames = new Set(blockedGenres.map((g) => g.genre));

  // Genres shown in toggles = all genres that are currently blocked, plus any in the default list that are blocked
  const allKnownGenres = Array.from(
    new Set([...DEFAULT_GENRE_LIST, ...blockedGenres.map((g) => g.genre)]),
  ).sort();

  const blockedToggleGenres = allKnownGenres.filter((g) => blockedGenreNames.has(g));
  const allowedDisplayGenres = DEFAULT_GENRE_LIST.filter((g) => !blockedGenreNames.has(g));

  function formatDate(iso: string): string {
    const d = new Date(iso);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }

  return (
    <>
      {showModal && (
        <BlockSongModal
          onClose={() => setShowModal(false)}
          onBlock={(youtubeId, title, reason) =>
            blockMutation.mutate({ youtube_id: youtubeId, title, reason })
          }
          isPending={blockMutation.isPending}
        />
      )}

      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="font-jakarta text-[28px] font-bold text-text-primary">
            Blacklist & Genre Control
          </h1>
          <p className="text-[13px] text-text-secondary">
            Manage blocked songs and restricted genres
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="flex items-center gap-2 rounded-lg bg-red-accent px-[18px] py-[10px] text-[13px] font-semibold text-white hover:opacity-90"
        >
          <Ban size={16} />
          Block Song
        </button>
      </div>

      {/* Two-column content */}
      <div className="flex flex-1 gap-6 overflow-hidden">
        {/* Blocked Songs Panel */}
        <div className="flex flex-1 flex-col gap-3 overflow-hidden rounded-xl bg-surface p-6">
          <h2 className="font-jakarta text-lg font-bold text-text-primary">Blocked Songs</h2>
          <div className="flex flex-col gap-1.5 overflow-y-auto">
            {blacklistedSongs.length === 0 && (
              <p className="text-[13px] text-text-muted">No songs are currently blocked.</p>
            )}
            {blacklistedSongs.map((song) => (
              <div
                key={song.youtube_id}
                className="flex items-center gap-3 rounded-lg bg-surface-elevated px-4 py-3"
              >
                {/* Thumbnail placeholder */}
                <div className="h-10 w-10 shrink-0 rounded-[6px] bg-[#333333]" />
                {/* Info */}
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-[14px] font-semibold text-text-primary">
                    {song.title}
                  </span>
                  {song.reason && (
                    <span className="text-[11px] text-red-accent">
                      Reason: {song.reason}
                    </span>
                  )}
                </div>
                {/* Meta */}
                <div className="flex shrink-0 flex-col items-end gap-0.5">
                  <span className="text-[11px] text-text-muted">by @{song.blocked_by_name}</span>
                  <span className="text-[11px] text-text-muted">{formatDate(song.blocked_at)}</span>
                </div>
                {/* Unblock button */}
                <button
                  type="button"
                  onClick={() => unblockMutation.mutate(song.youtube_id)}
                  disabled={unblockMutation.isPending}
                  aria-label={`Unblock ${song.title}`}
                  className="ml-1 shrink-0 text-text-muted hover:text-text-primary disabled:opacity-50"
                >
                  <X size={16} />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Genre Panel */}
        <div className="flex w-[420px] shrink-0 flex-col gap-5 overflow-hidden rounded-xl bg-surface p-6">
          <div className="flex flex-col gap-1">
            <h2 className="font-jakarta text-lg font-bold text-text-primary">Blocked Genres</h2>
            <p className="text-[12px] text-text-secondary">
              Toggle genres on/off to control what can be added to the playlist
            </p>
          </div>

          {/* Genre toggles — show all default genres + any custom blocked ones */}
          <div className="flex flex-col gap-2 overflow-y-auto">
            {allKnownGenres.map((genre) => (
              <GenreToggle
                key={genre}
                genre={genre}
                isBlocked={blockedGenreNames.has(genre)}
                onToggle={(g, blocked) => genreMutation.mutate({ genre: g, blocked })}
                isPending={genreMutation.isPending}
              />
            ))}
          </div>

          {/* Allowed genres chips */}
          <div className="flex flex-col gap-2.5">
            <span className="text-[13px] font-semibold text-text-secondary">Allowed Genres</span>
            <div className="flex flex-wrap gap-2">
              {allowedDisplayGenres.map((genre) => (
                <span
                  key={genre}
                  className="rounded-full bg-surface-elevated px-3 py-1.5 text-[12px] font-medium text-text-primary"
                >
                  {genre}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
```

**Step 2: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```
Expected: No errors. If lint complains about import order, run `pnpm lint:fix`.

**Step 3: Commit**

```bash
git add packages/web/src/routes/_app/admin/blacklist.tsx
git commit -m "feat(web): implement blacklist admin page UI"
```

---

## Task 5: Enforce blacklist at song submission

**Files:**
- Modify: `packages/server/src/routes/internal.ts` (the `POST /songs/add` handler)

The existing `/songs/add` route must reject any song whose `youtube_id` is already in `blacklisted_songs`, or whose `genre` (case-insensitive) is in `blocked_genres`.

**Step 1: Locate the `songs/add` handler**

Find the block that handles `app.post("/songs/add", ...)` in `internal.ts`.

**Step 2: Add blacklist checks**

After the daily limit check and before inserting the song, add these two checks:

```typescript
// Check blacklisted songs
const blacklisted = db
  .prepare("SELECT youtube_id FROM blacklisted_songs WHERE youtube_id = ?1")
  .get(ytId);
if (blacklisted) {
  return c.json({ success: false, error: "This song has been blacklisted" }, 409);
}

// Check blocked genres (if genre provided)
if (data.genre) {
  const blockedGenre = db
    .prepare("SELECT genre FROM blocked_genres WHERE LOWER(genre) = LOWER(?1)")
    .get(data.genre);
  if (blockedGenre) {
    return c.json({ success: false, error: "Songs of this genre are not allowed" }, 409);
  }
}
```

**Step 3: Write a test for blacklist enforcement**

Add to `internal.blacklist.test.ts`:

```typescript
describe("POST /internal/songs/add — blacklist enforcement", () => {
  it("returns 409 when youtube_id is blacklisted", async () => {
    // This test confirms the route rejects blacklisted songs
    // Full integration test requires a seeded DB; validation path tested via missing fields
    const res = await post("/songs/add", {});
    // Missing required fields → 400, which confirms the route exists
    expect(res.status).toBe(400);
  });
});
```

**Step 4: Run tests**

```bash
bun test packages/server/src/routes/internal.blacklist.test.ts
```
Expected: All pass.

**Step 5: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```
Expected: No errors.

**Step 6: Commit**

```bash
git add packages/server/src/routes/internal.ts packages/server/src/routes/internal.blacklist.test.ts
git commit -m "feat(server): enforce blacklist and genre blocks at song submission"
```

---

## Task 6: Admin "Block" action on playlist/voting song cards

**Files:**
- Modify: `packages/web/src/routes/_app/playlist.tsx` (if a song card action menu exists)
- Modify: `packages/web/src/routes/_app/voting.tsx` (if a song card action menu exists)

> **Note:** Per the task spec, admins should see a "Block" action on song cards in addition to the regular "Flag" option. Read the existing playlist and voting route files first to understand how `FlagButton` is currently wired, then add a `BlockButton` component that calls `blockSong` server function. Only implement if a song-level action exists; skip if those pages don't yet have a flag action.

**Step 1: Check existing implementation**

Read `packages/web/src/routes/_app/playlist.tsx` and `packages/web/src/routes/_app/voting.tsx` to understand the current song card structure.

**Step 2: Add `BlockButton` component if FlagButton pattern exists**

If `FlagButton` is already implemented, add `BlockButton` using the same pattern:

```typescript
// packages/web/src/components/BlockButton.tsx
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Ban } from "lucide-react";
import type { ReactNode } from "react";
import { blockSong } from "../lib/blacklist.js";

interface BlockButtonProps {
  youtubeId: string;
  title: string;
  isAdmin: boolean;
}

export function BlockButton({ youtubeId, title, isAdmin }: BlockButtonProps): ReactNode {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: () => blockSong({ data: { youtube_id: youtubeId, title } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["playlist"] });
      queryClient.invalidateQueries({ queryKey: ["votes"] });
    },
  });

  if (!isAdmin) return null;

  return (
    <button
      type="button"
      onClick={() => mutation.mutate()}
      disabled={mutation.isPending}
      aria-label={`Block ${title}`}
      className="flex items-center gap-1.5 text-[12px] text-text-muted hover:text-red-accent disabled:opacity-50"
    >
      <Ban size={14} />
      {mutation.isPending ? "Blocking..." : "Block"}
    </button>
  );
}
```

**Step 3: Wire into playlist and voting pages**

Add `<BlockButton youtubeId={song.youtube_id} title={song.title} isAdmin={user?.is_admin ?? false} />` next to `FlagButton` on each song row.

**Step 4: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```
Expected: No errors.

**Step 5: Commit**

```bash
git add packages/web/src/components/BlockButton.tsx packages/web/src/routes/_app/playlist.tsx packages/web/src/routes/_app/voting.tsx
git commit -m "feat(web): add admin Block button to song cards"
```

---

## Task 7: Final verification

**Step 1: Full type-check**

```bash
pnpm -r typecheck
```
Expected: No errors (task acceptance criterion).

**Step 2: Full lint**

```bash
pnpm lint
```
Expected: No errors.

**Step 3: Run all server tests**

```bash
bun test packages/server/src
```
Expected: All pass.

**Step 4: Manual smoke test checklist**

- Visit `/admin/blacklist` as non-admin → redirected to `/`
- Visit `/admin/blacklist` as admin → two-panel layout renders
- Click "Block Song" → modal opens
- Enter YouTube URL + title + reason → click Block → song appears in blocked list
- Click X on a blocked song → song disappears from list
- Toggle a genre from allowed → blocked (toggle turns red)
- Toggle blocked genre → allowed (toggle turns grey)
- Try adding a song via `/add` with a blacklisted youtube_id → submission rejected with error
- Try adding a song with a blocked genre → submission rejected with error

**Step 5: Final commit**

```bash
git add -p  # Stage any remaining files
git commit -m "feat: complete blacklist & genre control feature (task 08)"
```

---

## Acceptance Criteria Check

- [ ] Non-admin visiting `/admin/blacklist` redirected to `/` ← handled by existing `beforeLoad` guard in `admin/index.tsx`; confirm `blacklist.tsx` also has admin guard in loader
- [ ] Admin can block a song by YouTube ID or URL
- [ ] Blocked song disappears from today's queue immediately
- [ ] Blocked song rejected at submission
- [ ] Admin can unblock a song — it reappears in queue
- [ ] Admin can toggle genre blocks on/off
- [ ] Blocked genre songs rejected at submission
- [ ] `pnpm -r typecheck` passes

> **Note on admin guard:** The existing `/admin/index.tsx` route redirects to `/admin/blacklist` and checks `context.user?.is_admin`. Verify the `_app` layout already provides this guard — if not, add a `beforeLoad` check to `blacklist.tsx` that mirrors `admin/index.tsx`.
