# Add Song Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Allow authenticated users to submit a YouTube URL, validate it via oEmbed, enforce daily limits, and insert into the songs table; plus a `/add` UI page with preview, counter, and recent additions sidebar.

**Architecture:** Server-side validation routes are added to `packages/server/src/routes/internal.ts` as new POST endpoints. The web layer gets a new `/add` route with server functions in `packages/web/src/lib/songs.ts` that proxy to the server via `forwardToServer()`. All new magic numbers go into `packages/shared/src/constants.ts`. A new `Song` type is added to `packages/shared/src/types.ts`.

**Tech Stack:** Hono + bun:sqlite (server), TanStack Start + TanStack Query + Tailwind v4 (web), Zod (validation), YouTube oEmbed API (no key required).

---

## Task 1: Add shared types and constants

**Files:**
- Modify: `packages/shared/src/constants.ts`
- Modify: `packages/shared/src/types.ts`
- Modify: `packages/shared/src/index.ts` (re-exports are auto via `*`)

**Step 1: Add `DAILY_SONG_LIMIT` constant**

Open `packages/shared/src/constants.ts` and add:

```typescript
export const DAILY_SONG_LIMIT = 5;
export const PREVIEW_DEBOUNCE_MS = 500;
export const RECENT_ADDITIONS_LIMIT = 10;
```

**Step 2: Add `Song` and `SongPreview` types**

Open `packages/shared/src/types.ts` and append:

```typescript
export interface Song {
  id: number;
  youtube_url: string;
  youtube_id: string;
  title: string;
  thumbnail_url: string | null;
  added_by: string;
  date: string;
  status: string;
  genre: string | null;
  created_at: string;
}

export interface SongPreview {
  youtube_id: string;
  title: string;
  thumbnail_url: string;
}

export interface RecentAddition {
  title: string;
  thumbnail_url: string | null;
  added_by: string;
  created_at: string;
}

export interface TodayCount {
  count: number;
  limit: number;
}
```

**Step 3: Type-check**

```bash
pnpm -r typecheck
```
Expected: No errors.

**Step 4: Commit**

```bash
git add packages/shared/src/constants.ts packages/shared/src/types.ts
git commit -m "feat(shared): add Song types and daily limit constants"
```

---

## Task 2: Add `todayHCM()` time helper

**Files:**
- Create: `packages/server/src/lib/time.ts`

**Step 1: Write the failing test**

Create `packages/server/src/lib/time.test.ts`:

```typescript
import { describe, expect, it } from "bun:test";
import { todayHCM } from "./time.js";

describe("todayHCM", () => {
  it("returns a YYYY-MM-DD string", () => {
    const result = todayHCM();
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("returns a valid date", () => {
    const result = todayHCM();
    const parsed = new Date(result);
    expect(Number.isNaN(parsed.getTime())).toBe(false);
  });
});
```

**Step 2: Run test to verify it fails**

```bash
bun test packages/server/src/lib/time.test.ts
```
Expected: FAIL — "Cannot find module"

**Step 3: Write implementation**

Create `packages/server/src/lib/time.ts`:

```typescript
export function todayHCM(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
}
```

**Step 4: Run test to verify it passes**

```bash
bun test packages/server/src/lib/time.test.ts
```
Expected: PASS

**Step 5: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```
Expected: No errors.

**Step 6: Commit**

```bash
git add packages/server/src/lib/time.ts packages/server/src/lib/time.test.ts
git commit -m "feat(server): add todayHCM time helper"
```

---

## Task 3: Add server routes — preview, add, today-count, recent

**Files:**
- Modify: `packages/server/src/routes/internal.ts`

This task adds four new POST routes to the existing `internal.ts` file. All routes use the existing `validate()` and `validateBody()` helpers. The `authMiddleware` protects song-writing routes. The oEmbed fetch is done inline (no separate file needed — YAGNI).

### Background: How authMiddleware works

`authMiddleware` (defined in `packages/server/src/lib/middleware.ts`):
- Reads the request body as JSON
- Requires a `session_id` field
- Validates the session and sets `c.get("user")` and `c.get("body")` on the context
- The route handler then gets data from `c.get("body")` (not `c.req.json()` again)

For routes using `authMiddleware`, validate the body using `validateBody(schema, c.get("body"), c)`.

**Step 1: Write the failing tests**

Create `packages/server/src/routes/songs.test.ts`:

```typescript
import { describe, expect, it, beforeEach } from "bun:test";
import { app as mainApp } from "../index.js";

const SECRET = "test-secret";
const headers = {
  "Content-Type": "application/json",
  "x-internal-secret": SECRET,
};

// Helper: Create test user and session, return session_id
async function createTestSession(): Promise<string> {
  const userId = `U_TEST_${Date.now()}`;
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();

  // Insert via DB directly for test setup
  const db = (await import("../lib/db.js")).default;
  db.prepare(
    "INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)",
  ).run(userId, "Test User");
  db.prepare(
    "INSERT INTO sessions (id, user_id, expires_at) VALUES (?1, ?2, ?3)",
  ).run(sessionId, userId, expiresAt);

  return sessionId;
}

describe("POST /internal/songs/preview", () => {
  it("returns 400 for missing youtube_url", async () => {
    const res = await mainApp.request("/internal/songs/preview", {
      method: "POST",
      headers,
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
    const body = await res.json() as { success: boolean; error: string };
    expect(body.success).toBe(false);
  });

  it("returns 400 for invalid YouTube URL", async () => {
    const res = await mainApp.request("/internal/songs/preview", {
      method: "POST",
      headers,
      body: JSON.stringify({ youtube_url: "https://example.com/not-youtube" }),
    });
    expect(res.status).toBe(400);
    const body = await res.json() as { success: boolean; error: string };
    expect(body.success).toBe(false);
    expect(body.error).toContain("Invalid YouTube URL");
  });
});

describe("POST /internal/songs/today-count", () => {
  it("returns count=0 for user with no songs today", async () => {
    const sessionId = await createTestSession();
    const res = await mainApp.request("/internal/songs/today-count", {
      method: "POST",
      headers,
      body: JSON.stringify({ session_id: sessionId }),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as { success: boolean; data: { count: number; limit: number } };
    expect(body.success).toBe(true);
    expect(body.data.count).toBe(0);
    expect(body.data.limit).toBe(5);
  });
});

describe("POST /internal/songs/recent", () => {
  it("returns an empty array when no songs exist", async () => {
    const res = await mainApp.request("/internal/songs/recent", {
      method: "POST",
      headers,
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as { success: boolean; data: unknown[] };
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data)).toBe(true);
  });
});

describe("POST /internal/songs/add", () => {
  it("returns 401 without session_id", async () => {
    const res = await mainApp.request("/internal/songs/add", {
      method: "POST",
      headers,
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400); // authMiddleware returns 400 for missing session_id
    const body = await res.json() as { success: boolean };
    expect(body.success).toBe(false);
  });

  it("returns 400 for invalid YouTube URL", async () => {
    const sessionId = await createTestSession();
    const res = await mainApp.request("/internal/songs/add", {
      method: "POST",
      headers,
      body: JSON.stringify({
        session_id: sessionId,
        youtube_url: "https://example.com/not-youtube",
      }),
    });
    expect(res.status).toBe(400);
    const body = await res.json() as { success: boolean; error: string };
    expect(body.success).toBe(false);
    expect(body.error).toContain("Invalid YouTube URL");
  });
});
```

**Step 2: Run tests to verify they fail**

```bash
bun test packages/server/src/routes/songs.test.ts
```
Expected: FAIL — routes return 404

**Step 3: Write the YouTube URL validator helper (inline in internal.ts)**

Note the regex patterns from the task spec. Add these at the top of `internal.ts`, after existing imports:

```typescript
import { DAILY_SONG_LIMIT, RECENT_ADDITIONS_LIMIT } from "@music-player/shared";
import type { Song, SongPreview, RecentAddition, TodayCount } from "@music-player/shared";
import { todayHCM } from "../lib/time.js";
```

Add this helper function after the `validateBody` function:

```typescript
function extractYoutubeId(url: string): string | null {
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{11})/,
  ];
  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match) return match[1];
  }
  return null;
}
```

**Step 4: Add song routes to `packages/server/src/routes/internal.ts`**

At the bottom of `internal.ts` (before the `export` line), add:

```typescript
// ── Songs routes ──────────────────────────────────────────────────────

const previewSchema = z.object({
  youtube_url: z.string().url("Invalid YouTube URL"),
});

app.post("/songs/preview", async (c) => {
  const [data, error] = await validate(previewSchema, c);
  if (error) return error;

  const youtubeId = extractYoutubeId(data.youtube_url);
  if (!youtubeId) {
    return c.json({ success: false, error: "Invalid YouTube URL" }, 400);
  }

  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(data.youtube_url)}&format=json`;
  let oembedData: { title: string; thumbnail_url: string };
  try {
    const res = await fetch(oembedUrl);
    if (!res.ok) {
      return c.json({ success: false, error: "Video not found or unavailable" }, 400);
    }
    const json = await res.json() as { title?: string; thumbnail_url?: string };
    if (!json.title || !json.thumbnail_url) {
      return c.json({ success: false, error: "Video not found or unavailable" }, 400);
    }
    oembedData = { title: json.title, thumbnail_url: json.thumbnail_url };
  } catch {
    return c.json({ success: false, error: "Failed to fetch video metadata" }, 400);
  }

  const preview: SongPreview = {
    youtube_id: youtubeId,
    title: oembedData.title,
    thumbnail_url: oembedData.thumbnail_url,
  };

  return c.json({ success: true, data: preview });
});

const addSongSchema = z.object({
  youtube_url: z.string().url("Invalid YouTube URL"),
});

app.use("/songs/add", authMiddleware);

app.post("/songs/add", async (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(addSongSchema, body, c);
  if (error) return error;

  const youtubeId = extractYoutubeId(data.youtube_url);
  if (!youtubeId) {
    return c.json({ success: false, error: "Invalid YouTube URL" }, 400);
  }

  const today = todayHCM();

  // Check daily limit
  const countRow = db
    .prepare(
      "SELECT COUNT(*) as count FROM songs WHERE added_by = ?1 AND date = ?2",
    )
    .get(user.slack_id, today) as { count: number };
  if (countRow.count >= DAILY_SONG_LIMIT) {
    return c.json({ success: false, error: "Daily limit reached" }, 409);
  }

  // Check duplicate for today
  const duplicate = db
    .prepare("SELECT id FROM songs WHERE youtube_id = ?1 AND date = ?2")
    .get(youtubeId, today) as { id: number } | null;
  if (duplicate) {
    return c.json({ success: false, error: "Song already in today's queue" }, 409);
  }

  // Check blacklist
  const blacklisted = db
    .prepare("SELECT youtube_id FROM blacklisted_songs WHERE youtube_id = ?1")
    .get(youtubeId) as { youtube_id: string } | null;
  if (blacklisted) {
    return c.json({ success: false, error: "This song is blocked" }, 409);
  }

  // Fetch oEmbed metadata
  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(data.youtube_url)}&format=json`;
  let title: string;
  let thumbnailUrl: string;
  try {
    const res = await fetch(oembedUrl);
    if (!res.ok) {
      return c.json({ success: false, error: "Video not found or unavailable" }, 400);
    }
    const json = await res.json() as { title?: string; thumbnail_url?: string };
    if (!json.title || !json.thumbnail_url) {
      return c.json({ success: false, error: "Video not found or unavailable" }, 400);
    }
    title = json.title;
    thumbnailUrl = json.thumbnail_url;
  } catch {
    return c.json({ success: false, error: "Failed to fetch video metadata" }, 400);
  }

  // Check blocked genre (genre field is unknown at submission — skip for now per schema, genre is NULL on insert)

  // Insert
  const song = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, thumbnail_url, added_by, date)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       RETURNING *`,
    )
    .get(data.youtube_url, youtubeId, title, thumbnailUrl, user.slack_id, today) as Song;

  return c.json({ success: true, data: song });
});

app.use("/songs/today-count", authMiddleware);

app.post("/songs/today-count", (c) => {
  const user = c.get("user");
  const today = todayHCM();

  const row = db
    .prepare(
      "SELECT COUNT(*) as count FROM songs WHERE added_by = ?1 AND date = ?2",
    )
    .get(user.slack_id, today) as { count: number };

  const result: TodayCount = { count: row.count, limit: DAILY_SONG_LIMIT };
  return c.json({ success: true, data: result });
});

app.post("/songs/recent", (c) => {
  const today = todayHCM();

  const rows = db
    .prepare(
      `SELECT s.title, s.thumbnail_url, u.display_name as added_by, s.created_at
       FROM songs s
       JOIN users u ON u.slack_id = s.added_by
       WHERE s.date = ?1
       ORDER BY s.created_at DESC
       LIMIT ?2`,
    )
    .all(today, RECENT_ADDITIONS_LIMIT) as RecentAddition[];

  return c.json({ success: true, data: rows });
});
```

**Step 5: Run tests to verify they pass**

```bash
bun test packages/server/src/routes/songs.test.ts
```
Expected: PASS (note: preview and add tests that call oEmbed will pass structural checks; the URL validation tests will pass without network calls)

**Step 6: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```
Expected: No errors.

**Step 7: Commit**

```bash
git add packages/server/src/routes/internal.ts packages/server/src/routes/songs.test.ts
git commit -m "feat(server): add songs preview/add/today-count/recent routes"
```

---

## Task 4: Add web server functions for songs

**Files:**
- Create: `packages/web/src/lib/songs.ts`

**Step 1: Write the file**

Create `packages/web/src/lib/songs.ts`:

```typescript
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import type { Song, SongPreview, RecentAddition, TodayCount } from "@music-player/shared";
import { forwardToServer } from "./internal-api.js";

const previewInputSchema = z.object({
  youtube_url: z.string().url(),
});

const addSongInputSchema = z.object({
  youtube_url: z.string().url(),
});

export const previewSong = createServerFn({ method: "POST" })
  .inputValidator(previewInputSchema)
  .handler(async ({ data }): Promise<SongPreview> => {
    return forwardToServer<SongPreview>("/songs/preview", data);
  });

export const addSong = createServerFn({ method: "POST" })
  .inputValidator(addSongInputSchema)
  .handler(async ({ data }): Promise<Song> => {
    const sessionId = getCookie("session_id");
    return forwardToServer<Song>("/songs/add", { ...data, session_id: sessionId });
  });

export const getTodayCount = createServerFn({ method: "POST" })
  .handler(async (): Promise<TodayCount> => {
    const sessionId = getCookie("session_id");
    return forwardToServer<TodayCount>("/songs/today-count", { session_id: sessionId });
  });

export const getRecentAdditions = createServerFn({ method: "POST" })
  .handler(async (): Promise<RecentAddition[]> => {
    return forwardToServer<RecentAddition[]>("/songs/recent", {});
  });
```

**Step 2: Type-check**

```bash
pnpm -r typecheck
```
Expected: No errors.

**Step 3: Lint fix**

```bash
pnpm lint:fix
```

**Step 4: Commit**

```bash
git add packages/web/src/lib/songs.ts
git commit -m "feat(web): add songs server functions"
```

---

## Task 5: Build the `/add` route UI

**Files:**
- Create: `packages/web/src/routes/add.tsx`

This is the main UI for adding songs. The design shows:
- Left: YouTube URL input + "Add Song" button + song preview card
- Top-right: `X/5 songs added today` counter
- Right sidebar: Recent Additions list (last 10 songs added today across all users)
- Bottom: Slack hint text

**Step 1: Write the route file**

Create `packages/web/src/routes/add.tsx`:

```tsx
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect, useRef } from "react";
import type { SongPreview, RecentAddition, TodayCount } from "@music-player/shared";
import { DAILY_SONG_LIMIT, PREVIEW_DEBOUNCE_MS } from "@music-player/shared";
import { previewSong, addSong, getTodayCount, getRecentAdditions } from "../lib/songs.js";

export const Route = createFileRoute("/add")({
  beforeLoad: ({ context }) => {
    if (!context.user) {
      throw redirect({ to: "/login" });
    }
  },
  loader: async () => {
    const [todayCount, recentAdditions] = await Promise.all([
      getTodayCount(),
      getRecentAdditions(),
    ]);
    return { todayCount, recentAdditions };
  },
  component: AddSongPage,
});

function AddSongPage() {
  const { todayCount: initialCount, recentAdditions: initialRecent } = Route.useLoaderData();
  const queryClient = useQueryClient();

  const [url, setUrl] = useState("");
  const [debouncedUrl, setDebouncedUrl] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Debounce URL input
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setDebouncedUrl(url);
    }, PREVIEW_DEBOUNCE_MS);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [url]);

  const { data: todayCount } = useQuery<TodayCount>({
    queryKey: ["songs", "today-count"],
    queryFn: () => getTodayCount(),
    initialData: initialCount,
    staleTime: 30_000,
  });

  const { data: recentAdditions } = useQuery<RecentAddition[]>({
    queryKey: ["songs", "recent"],
    queryFn: () => getRecentAdditions(),
    initialData: initialRecent,
    staleTime: 30_000,
  });

  const {
    data: preview,
    error: previewError,
    isFetching: isPreviewing,
  } = useQuery<SongPreview>({
    queryKey: ["songs", "preview", debouncedUrl],
    queryFn: () => previewSong({ data: { youtube_url: debouncedUrl } }),
    enabled: debouncedUrl.length > 0,
    retry: false,
    staleTime: 60_000,
  });

  const addMutation = useMutation({
    mutationFn: () => addSong({ data: { youtube_url: url } }),
    onSuccess: () => {
      setUrl("");
      setDebouncedUrl("");
      setSubmitError(null);
      queryClient.invalidateQueries({ queryKey: ["songs", "today-count"] });
      queryClient.invalidateQueries({ queryKey: ["songs", "recent"] });
    },
    onError: (error: Error) => {
      setSubmitError(error.message);
    },
  });

  const isAtLimit = (todayCount?.count ?? 0) >= DAILY_SONG_LIMIT;

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-5xl mx-auto px-4 py-8">

        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <h1 className="text-2xl font-bold text-gray-900">Add Song</h1>
          <span className="text-sm font-medium text-gray-500">
            {todayCount?.count ?? 0}/{DAILY_SONG_LIMIT} songs added today
          </span>
        </div>

        <div className="flex gap-6">
          {/* Left: Add form */}
          <div className="flex-1">
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
              <div className="flex gap-3">
                <input
                  type="url"
                  value={url}
                  onChange={(e) => {
                    setUrl(e.target.value);
                    setSubmitError(null);
                  }}
                  placeholder="Paste YouTube link here..."
                  disabled={isAtLimit}
                  className="flex-1 px-4 py-2.5 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent disabled:bg-gray-100 disabled:text-gray-400"
                />
                <button
                  type="button"
                  onClick={() => addMutation.mutate()}
                  disabled={!url || !preview || isAtLimit || addMutation.isPending}
                  className="px-5 py-2.5 rounded-lg text-sm font-medium text-white bg-green-600 hover:bg-green-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
                >
                  {addMutation.isPending ? "Adding..." : "Add Song"}
                </button>
              </div>

              {/* Error */}
              {(submitError ?? (previewError instanceof Error ? previewError.message : null)) && (
                <p className="mt-2 text-sm text-red-600">
                  {submitError ?? (previewError instanceof Error ? previewError.message : null)}
                </p>
              )}

              {/* Daily limit reached */}
              {isAtLimit && (
                <p className="mt-2 text-sm text-amber-600 font-medium">
                  Daily limit reached. Come back tomorrow!
                </p>
              )}

              {/* Preview card */}
              {isPreviewing && (
                <div className="mt-4 flex items-center gap-3 p-3 bg-gray-50 rounded-lg animate-pulse">
                  <div className="w-20 h-14 bg-gray-200 rounded" />
                  <div className="h-4 bg-gray-200 rounded w-48" />
                </div>
              )}

              {preview && !isPreviewing && (
                <SongPreviewCard preview={preview} />
              )}
            </div>

            {/* Slack hint */}
            <p className="mt-4 text-sm text-gray-500 text-center">
              Add songs via Slack too — use{" "}
              <code className="px-1.5 py-0.5 bg-gray-100 rounded text-xs font-mono">/add [youtube-url]</code>{" "}
              in <span className="font-medium">#music</span>
            </p>
          </div>

          {/* Right: Recent additions */}
          <div className="w-72 shrink-0">
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
              <h2 className="text-sm font-semibold text-gray-700 mb-3">Recent Additions</h2>
              {!recentAdditions || recentAdditions.length === 0 ? (
                <p className="text-sm text-gray-400">No songs added today yet.</p>
              ) : (
                <ul className="space-y-3">
                  {recentAdditions.map((item) => (
                    <RecentAdditionItem key={`${item.added_by}-${item.created_at}`} item={item} />
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface SongPreviewCardProps {
  preview: SongPreview;
}

function SongPreviewCard({ preview }: SongPreviewCardProps) {
  return (
    <div className="mt-4 flex items-center gap-3 p-3 bg-gray-50 rounded-lg border border-gray-200">
      <img
        src={preview.thumbnail_url}
        alt={preview.title}
        className="w-20 h-14 object-cover rounded"
      />
      <div className="min-w-0">
        <p className="text-sm font-medium text-gray-900 truncate">{preview.title}</p>
        <p className="text-xs text-gray-400 mt-0.5">{preview.youtube_id}</p>
      </div>
    </div>
  );
}

interface RecentAdditionItemProps {
  item: RecentAddition;
}

function RecentAdditionItem({ item }: RecentAdditionItemProps) {
  return (
    <li className="flex items-center gap-2">
      {item.thumbnail_url ? (
        <img
          src={item.thumbnail_url}
          alt={item.title}
          className="w-10 h-7 object-cover rounded shrink-0"
        />
      ) : (
        <div className="w-10 h-7 bg-gray-200 rounded shrink-0" />
      )}
      <div className="min-w-0">
        <p className="text-xs font-medium text-gray-800 truncate">{item.title}</p>
        <p className="text-xs text-gray-400 truncate">{item.added_by}</p>
      </div>
    </li>
  );
}
```

**Step 2: Type-check**

```bash
pnpm -r typecheck
```
Expected: No errors.

**Step 3: Lint fix**

```bash
pnpm lint:fix
```

**Step 4: Verify route tree generates correctly**

TanStack Router auto-generates `routeTree.gen.ts` when the dev server runs. Start dev server briefly to regenerate:

```bash
pnpm --filter @music-player/web dev &
sleep 3
kill %1
```

Or simply run typecheck — if the route file is well-formed, typecheck will pass even without regeneration. Route tree is regenerated automatically on next `pnpm dev`.

**Step 5: Commit**

```bash
git add packages/web/src/routes/add.tsx
git commit -m "feat(web): add /add route with song submission UI"
```

---

## Task 6: Final validation

**Step 1: Run all tests**

```bash
bun test packages/server/src
```
Expected: All tests PASS

**Step 2: Full type-check**

```bash
pnpm -r typecheck
```
Expected: No errors.

**Step 3: Full lint**

```bash
pnpm lint
```
Expected: No lint errors. If there are auto-fixable issues run `pnpm lint:fix` first.

**Step 4: Acceptance criteria verification**

Manually verify against task spec acceptance criteria:
- [ ] Valid YouTube URL fetches preview (title + thumbnail) before submit — covered by `previewSong` + debounce + preview card
- [ ] Invalid URL shows error message — `extractYoutubeId` returns null → 400
- [ ] Private/unavailable video shows error — oEmbed returns non-200 → "Video not found or unavailable"
- [ ] 6th submission returns "Daily limit reached" — count >= DAILY_SONG_LIMIT check
- [ ] Duplicate URL on same day returns "Song already in today's queue" — duplicate check
- [ ] Blacklisted song returns "This song is blocked" — blacklist check
- [ ] Counter shows correct count — `todayCount` query updates after successful add
- [ ] Recent Additions updates after add — `invalidateQueries` on success
- [ ] `pnpm -r typecheck` passes — verified in step 2

**Step 5: Final commit if any cleanup needed**

```bash
git add -p
git commit -m "chore: final cleanup for add-song feature"
```

---

## Acceptance Criteria Summary

| Criterion | Implementation |
|---|---|
| Valid YouTube URL → preview | `POST /songs/preview` + 500ms debounce + `SongPreviewCard` |
| Invalid URL → error | Regex `extractYoutubeId` returns null → 400 + inline error |
| Private video → error | oEmbed non-200 → "Video not found or unavailable" |
| 6th song → "Daily limit reached" | Count check `>= DAILY_SONG_LIMIT` → 409 |
| Duplicate → "Song already in today's queue" | UNIQUE check + explicit query → 409 |
| Blacklisted → "This song is blocked" | `blacklisted_songs` lookup → 409 |
| Counter shows X/5 | `getTodayCount` loader + `invalidateQueries` after add |
| Recent Additions updates | `getRecentAdditions` + `invalidateQueries` after add |
| `pnpm -r typecheck` passes | Verified in Task 6 |

---

## File Map

| File | Action |
|---|---|
| `packages/shared/src/constants.ts` | Add `DAILY_SONG_LIMIT`, `PREVIEW_DEBOUNCE_MS`, `RECENT_ADDITIONS_LIMIT` |
| `packages/shared/src/types.ts` | Add `Song`, `SongPreview`, `RecentAddition`, `TodayCount` |
| `packages/server/src/lib/time.ts` | Create `todayHCM()` helper |
| `packages/server/src/lib/time.test.ts` | Create tests for `todayHCM()` |
| `packages/server/src/routes/internal.ts` | Add 4 new song routes + `extractYoutubeId` helper |
| `packages/server/src/routes/songs.test.ts` | Create integration tests for song routes |
| `packages/web/src/lib/songs.ts` | Create server functions for songs |
| `packages/web/src/routes/add.tsx` | Create `/add` page UI |
