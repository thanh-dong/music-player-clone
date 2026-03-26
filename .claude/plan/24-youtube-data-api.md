# YouTube Data API Integration + Embeddability Check

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Replace oEmbed with YouTube Data API v3 to get embeddability checks, duration, and genre detection — blocking non-embeddable videos at preview time.

**Architecture:** Add a `youtube.ts` module in `packages/server/src/lib/` that calls the YouTube Data API v3 with `part=snippet,contentDetails,status`. The preview route calls this to get metadata + embeddable flag. If `YOUTUBE_API_KEY` is not set, falls back to existing oEmbed. The add route also uses the new module for metadata. UI already handles preview errors — no new components needed.

**Tech Stack:** YouTube Data API v3, Bun server, Hono routes, TanStack Query

---

### Task 1: Add YouTube API key to environment config

**Files:**
- Modify: `.env.example`
- Modify: `packages/server/src/lib/config.ts:16`

**Step 1: Add `YOUTUBE_API_KEY` to `.env.example`**

Add this line after the Slack Bot section:

```
# --- YouTube Data API ---
YOUTUBE_API_KEY=                  # YouTube Data API v3 key (optional, enables embeddability check + genre detection)
```

**Step 2: Export optional config in `config.ts`**

Add after line 16 (`ADMIN_SLACK_ID`):

```typescript
export const YOUTUBE_API_KEY = process.env.YOUTUBE_API_KEY ?? "";
```

Note: This is intentionally optional (not `requireEnv`). The app falls back to oEmbed when unset.

**Step 3: Commit**

```bash
git add .env.example packages/server/src/lib/config.ts
git commit -m "chore: add optional YOUTUBE_API_KEY env var"
```

---

### Task 2: Create `youtube.ts` module with Data API + oEmbed fallback

**Files:**
- Create: `packages/server/src/lib/youtube.ts`
- Test: `packages/server/src/lib/youtube.test.ts`

**Step 1: Write the failing test**

Create `packages/server/src/lib/youtube.test.ts`:

```typescript
import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";

// We need to mock config BEFORE importing youtube.ts
// Save original env
const origApiKey = process.env.YOUTUBE_API_KEY;
const originalFetch = global.fetch;

describe("fetchVideoMetadata", () => {
  afterEach(() => {
    global.fetch = originalFetch;
    if (origApiKey !== undefined) {
      process.env.YOUTUBE_API_KEY = origApiKey;
    } else {
      delete process.env.YOUTUBE_API_KEY;
    }
  });

  describe("with YOUTUBE_API_KEY set", () => {
    beforeEach(() => {
      process.env.YOUTUBE_API_KEY = "test-api-key";
    });

    it("returns metadata with embeddable=true for embeddable video", async () => {
      global.fetch = mock(async (url: string | URL | Request) => {
        const urlStr = url.toString();
        if (urlStr.includes("googleapis.com")) {
          return new Response(
            JSON.stringify({
              items: [
                {
                  snippet: {
                    title: "Test Song",
                    thumbnails: { high: { url: "https://i.ytimg.com/vi/abc/hqdefault.jpg" } },
                    categoryId: "10",
                    tags: ["rock", "indie"],
                  },
                  contentDetails: { duration: "PT3M45S" },
                  status: { embeddable: true },
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response("", { status: 404 });
      }) as unknown as typeof fetch;

      const { fetchVideoMetadata } = await import("./youtube.js");
      const result = await fetchVideoMetadata("abc12345678");

      expect(result.title).toBe("Test Song");
      expect(result.thumbnail_url).toBe("https://i.ytimg.com/vi/abc/hqdefault.jpg");
      expect(result.embeddable).toBe(true);
      expect(result.duration_seconds).toBe(225);
      expect(result.category).toBe("Music");
    });

    it("returns embeddable=false for non-embeddable video", async () => {
      global.fetch = mock(async (url: string | URL | Request) => {
        const urlStr = url.toString();
        if (urlStr.includes("googleapis.com")) {
          return new Response(
            JSON.stringify({
              items: [
                {
                  snippet: {
                    title: "Blocked Video",
                    thumbnails: { high: { url: "https://i.ytimg.com/vi/xyz/hqdefault.jpg" } },
                    categoryId: "10",
                    tags: [],
                  },
                  contentDetails: { duration: "PT2M10S" },
                  status: { embeddable: false },
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response("", { status: 404 });
      }) as unknown as typeof fetch;

      const { fetchVideoMetadata } = await import("./youtube.js");
      const result = await fetchVideoMetadata("xyz12345678");

      expect(result.embeddable).toBe(false);
    });

    it("returns null when video not found (empty items)", async () => {
      global.fetch = mock(async (url: string | URL | Request) => {
        const urlStr = url.toString();
        if (urlStr.includes("googleapis.com")) {
          return new Response(JSON.stringify({ items: [] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response("", { status: 404 });
      }) as unknown as typeof fetch;

      const { fetchVideoMetadata } = await import("./youtube.js");
      const result = await fetchVideoMetadata("notfound1234");

      expect(result).toBeNull();
    });

    it("falls back to oEmbed when Data API fails", async () => {
      global.fetch = mock(async (url: string | URL | Request) => {
        const urlStr = url.toString();
        if (urlStr.includes("googleapis.com")) {
          return new Response("", { status: 500 });
        }
        if (urlStr.includes("youtube.com/oembed")) {
          return new Response(
            JSON.stringify({
              title: "Fallback Title",
              thumbnail_url: "https://i.ytimg.com/vi/fall/hqdefault.jpg",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response("", { status: 404 });
      }) as unknown as typeof fetch;

      const { fetchVideoMetadata } = await import("./youtube.js");
      const result = await fetchVideoMetadata("fallback1234");

      expect(result).not.toBeNull();
      expect(result!.title).toBe("Fallback Title");
      expect(result!.embeddable).toBeNull();
      expect(result!.duration_seconds).toBeNull();
    });
  });

  describe("without YOUTUBE_API_KEY", () => {
    beforeEach(() => {
      delete process.env.YOUTUBE_API_KEY;
    });

    it("uses oEmbed and returns null for embeddable/duration", async () => {
      global.fetch = mock(async (url: string | URL | Request) => {
        const urlStr = url.toString();
        if (urlStr.includes("youtube.com/oembed")) {
          return new Response(
            JSON.stringify({
              title: "oEmbed Title",
              thumbnail_url: "https://i.ytimg.com/vi/oemb/hqdefault.jpg",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response("", { status: 404 });
      }) as unknown as typeof fetch;

      const { fetchVideoMetadata } = await import("./youtube.js");
      const result = await fetchVideoMetadata("oembed123456");

      expect(result).not.toBeNull();
      expect(result!.title).toBe("oEmbed Title");
      expect(result!.embeddable).toBeNull();
      expect(result!.duration_seconds).toBeNull();
      expect(result!.category).toBeNull();
    });

    it("returns null when oEmbed returns 404", async () => {
      global.fetch = mock(async () => {
        return new Response("", { status: 404 });
      }) as unknown as typeof fetch;

      const { fetchVideoMetadata } = await import("./youtube.js");
      const result = await fetchVideoMetadata("gone12345678");

      expect(result).toBeNull();
    });
  });
});

describe("parseISO8601Duration", () => {
  it("parses PT3M45S to 225 seconds", async () => {
    const { parseISO8601Duration } = await import("./youtube.js");
    expect(parseISO8601Duration("PT3M45S")).toBe(225);
  });

  it("parses PT1H2M3S to 3723 seconds", async () => {
    const { parseISO8601Duration } = await import("./youtube.js");
    expect(parseISO8601Duration("PT1H2M3S")).toBe(3723);
  });

  it("parses PT5M to 300 seconds", async () => {
    const { parseISO8601Duration } = await import("./youtube.js");
    expect(parseISO8601Duration("PT5M")).toBe(300);
  });

  it("parses PT30S to 30 seconds", async () => {
    const { parseISO8601Duration } = await import("./youtube.js");
    expect(parseISO8601Duration("PT30S")).toBe(30);
  });

  it("returns 0 for unparseable duration", async () => {
    const { parseISO8601Duration } = await import("./youtube.js");
    expect(parseISO8601Duration("invalid")).toBe(0);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `bun test packages/server/src/lib/youtube.test.ts`
Expected: FAIL — module `./youtube.js` not found

**Step 3: Write the implementation**

Create `packages/server/src/lib/youtube.ts`:

```typescript
import { YOUTUBE_API_KEY } from "./config.js";

const YT_CATEGORIES: Record<string, string> = {
  "1": "Film & Animation",
  "2": "Autos & Vehicles",
  "10": "Music",
  "15": "Pets & Animals",
  "17": "Sports",
  "18": "Short Movies",
  "19": "Travel & Events",
  "20": "Gaming",
  "21": "Videoblogging",
  "22": "People & Blogs",
  "23": "Comedy",
  "24": "Entertainment",
  "25": "News & Politics",
  "26": "Howto & Style",
  "27": "Education",
  "28": "Science & Technology",
  "29": "Nonprofits & Activism",
  "30": "Movies",
  "43": "Shows",
  "44": "Trailers",
};

export interface VideoMetadata {
  title: string;
  thumbnail_url: string;
  embeddable: boolean | null;
  duration_seconds: number | null;
  category: string | null;
  tags: string[];
}

interface YouTubeDataApiItem {
  snippet: {
    title: string;
    thumbnails: { high?: { url: string }; medium?: { url: string }; default?: { url: string } };
    categoryId: string;
    tags?: string[];
  };
  contentDetails: { duration: string };
  status: { embeddable: boolean };
}

interface YouTubeDataApiResponse {
  items?: YouTubeDataApiItem[];
}

interface OEmbedResponse {
  title?: string;
  thumbnail_url?: string;
}

export function parseISO8601Duration(duration: string): number {
  const match = duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;
  const hours = parseInt(match[1] ?? "0", 10);
  const minutes = parseInt(match[2] ?? "0", 10);
  const seconds = parseInt(match[3] ?? "0", 10);
  return hours * 3600 + minutes * 60 + seconds;
}

async function fetchViaDataApi(youtubeId: string): Promise<VideoMetadata | null> {
  const url = `https://www.googleapis.com/youtube/v3/videos?id=${encodeURIComponent(youtubeId)}&part=snippet,contentDetails,status&key=${encodeURIComponent(YOUTUBE_API_KEY)}`;

  const res = await fetch(url);
  if (!res.ok) return null;

  const json = (await res.json()) as YouTubeDataApiResponse;
  if (!json.items || json.items.length === 0) return null;

  const item = json.items[0];
  const thumbnails = item.snippet.thumbnails;
  const thumbnailUrl =
    thumbnails.high?.url ?? thumbnails.medium?.url ?? thumbnails.default?.url ?? "";

  return {
    title: item.snippet.title,
    thumbnail_url: thumbnailUrl,
    embeddable: item.status.embeddable,
    duration_seconds: parseISO8601Duration(item.contentDetails.duration),
    category: YT_CATEGORIES[item.snippet.categoryId] ?? null,
    tags: item.snippet.tags ?? [],
  };
}

async function fetchViaOEmbed(youtubeId: string): Promise<VideoMetadata | null> {
  const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${youtubeId}`)}&format=json`;

  const res = await fetch(url);
  if (!res.ok) return null;

  const json = (await res.json()) as OEmbedResponse;
  if (!json.title || !json.thumbnail_url) return null;

  return {
    title: json.title,
    thumbnail_url: json.thumbnail_url,
    embeddable: null,
    duration_seconds: null,
    category: null,
    tags: [],
  };
}

export async function fetchVideoMetadata(youtubeId: string): Promise<VideoMetadata | null> {
  if (YOUTUBE_API_KEY) {
    try {
      const result = await fetchViaDataApi(youtubeId);
      if (result) return result;
      // Video not found via Data API — try oEmbed as last resort
    } catch {
      // Data API failed (network, rate limit, etc.) — fall back to oEmbed
    }
  }

  return fetchViaOEmbed(youtubeId);
}
```

**Step 4: Run test to verify it passes**

Run: `bun test packages/server/src/lib/youtube.test.ts`
Expected: All tests PASS

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 6: Commit**

```bash
git add packages/server/src/lib/youtube.ts packages/server/src/lib/youtube.test.ts
git commit -m "feat: add youtube.ts module with Data API + oEmbed fallback"
```

---

### Task 3: Update preview route to use `fetchVideoMetadata` and check embeddability

**Files:**
- Modify: `packages/server/src/routes/internal.ts:720-752` (the `/songs/preview` handler)
- Test: `packages/server/src/routes/songs.test.ts`

**Step 1: Write the failing tests**

Add to `packages/server/src/routes/songs.test.ts`, inside the existing `describe("POST /internal/songs/preview")` block:

```typescript
  it("returns preview data for a valid embeddable YouTube URL", async () => {
    const res = await app.fetch(
      new Request("http://localhost/internal/songs/preview", {
        method: "POST",
        headers,
        body: JSON.stringify({ youtube_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" }),
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: { youtube_id: string; title: string; thumbnail_url: string } };
    expect(body.success).toBe(true);
    expect(body.data.youtube_id).toBe("dQw4w9WgXcQ");
    expect(body.data.title).toBe("Test Video");
  });

  it("returns 400 when video is not embeddable", async () => {
    // Override mockFetch to return embeddable: false from Data API
    const prevFetch = global.fetch;
    global.fetch = mock(async (url: string | URL | Request) => {
      const urlStr = url.toString();
      if (urlStr.includes("googleapis.com")) {
        return new Response(
          JSON.stringify({
            items: [
              {
                snippet: {
                  title: "Blocked Video",
                  thumbnails: { high: { url: "https://i.ytimg.com/vi/blocked/hqdefault.jpg" } },
                  categoryId: "10",
                  tags: [],
                },
                contentDetails: { duration: "PT3M00S" },
                status: { embeddable: false },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (urlStr.includes("youtube.com/oembed")) {
        return new Response(
          JSON.stringify({ title: "Blocked Video", thumbnail_url: "https://i.ytimg.com/vi/blocked/hqdefault.jpg" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("", { status: 404 });
    }) as unknown as typeof fetch;

    const res = await app.fetch(
      new Request("http://localhost/internal/songs/preview", {
        method: "POST",
        headers,
        body: JSON.stringify({ youtube_url: "https://www.youtube.com/watch?v=blocked12345" }),
      }),
    );

    global.fetch = prevFetch;

    expect(res.status).toBe(400);
    const body = (await res.json()) as { success: boolean; error: string };
    expect(body.success).toBe(false);
    expect(body.error).toContain("cannot be played outside YouTube");
  });
```

Note: The embeddability test requires `YOUTUBE_API_KEY` to be set in the test environment. Add at the top of the test file, before any imports:

```typescript
process.env.YOUTUBE_API_KEY = "test-api-key";
```

**Step 2: Run test to verify the new tests fail**

Run: `bun test packages/server/src/routes/songs.test.ts`
Expected: New tests FAIL — preview route still uses inline oEmbed, not `fetchVideoMetadata`

**Step 3: Update the preview route**

Replace the `/songs/preview` handler in `packages/server/src/routes/internal.ts` (lines 720-752) with:

```typescript
app.post("/songs/preview", async (c) => {
  const [data, error] = await validate(previewSchema, c);
  if (error) return error;

  const youtubeId = extractYoutubeId(data.youtube_url);
  if (!youtubeId) {
    return c.json({ success: false, error: "Invalid YouTube URL" }, 400);
  }

  const metadata = await fetchVideoMetadata(youtubeId);
  if (!metadata) {
    return c.json({ success: false, error: "Video not found or unavailable" }, 400);
  }

  if (metadata.embeddable === false) {
    return c.json(
      { success: false, error: "This video cannot be played outside YouTube. Please try a different video." },
      400,
    );
  }

  const preview: SongPreview = {
    youtube_id: youtubeId,
    title: metadata.title,
    thumbnail_url: metadata.thumbnail_url,
  };

  return c.json({ success: true, data: preview });
});
```

Add this import at the top of the file (with other lib imports):

```typescript
import { fetchVideoMetadata } from "../lib/youtube.js";
```

**Step 4: Update the mockFetch in the test file**

The existing `mockFetch` at the top of `songs.test.ts` needs to also handle Data API calls. Update it to:

```typescript
const mockFetch = mock(async (url: string | URL | Request, opts?: RequestInit) => {
  const urlStr = url.toString();
  if (urlStr.includes("googleapis.com")) {
    return new Response(
      JSON.stringify({
        items: [
          {
            snippet: {
              title: "Test Video",
              thumbnails: { high: { url: "https://i.ytimg.com/test.jpg" } },
              categoryId: "10",
              tags: [],
            },
            contentDetails: { duration: "PT3M30S" },
            status: { embeddable: true },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }
  if (urlStr.includes("youtube.com/oembed")) {
    return new Response(
      JSON.stringify({ title: "Test Video", thumbnail_url: "https://i.ytimg.com/test.jpg" }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }
  return originalFetch(url, opts);
});
```

**Step 5: Run tests**

Run: `bun test packages/server/src/routes/songs.test.ts`
Expected: All tests PASS

**Step 6: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 7: Commit**

```bash
git add packages/server/src/routes/internal.ts packages/server/src/routes/songs.test.ts
git commit -m "feat: check video embeddability in preview route via Data API"
```

---

### Task 4: Update `addSongCore` to use `fetchVideoMetadata`

**Files:**
- Modify: `packages/server/src/lib/add-song.ts:77-94` (replace inline oEmbed with `fetchVideoMetadata`)

**Step 1: Write the failing test**

Add to `packages/server/src/routes/songs.test.ts`, in the existing `describe("POST /internal/songs/add")` block:

```typescript
  it("stores genre when Data API returns category and tags", async () => {
    // Override fetch to return genre data
    const prevFetch = global.fetch;
    global.fetch = mock(async (url: string | URL | Request) => {
      const urlStr = url.toString();
      if (urlStr.includes("googleapis.com")) {
        return new Response(
          JSON.stringify({
            items: [
              {
                snippet: {
                  title: "Rock Song",
                  thumbnails: { high: { url: "https://i.ytimg.com/vi/rock/hqdefault.jpg" } },
                  categoryId: "10",
                  tags: ["rock", "guitar"],
                },
                contentDetails: { duration: "PT4M00S" },
                status: { embeddable: true },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (urlStr.includes("youtube.com/oembed")) {
        return new Response(
          JSON.stringify({ title: "Rock Song", thumbnail_url: "https://i.ytimg.com/vi/rock/hqdefault.jpg" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("", { status: 404 });
    }) as unknown as typeof fetch;

    const sessionId = await createTestSession();
    const uniqueId = crypto.randomUUID().replace(/-/g, "").slice(0, 11);
    const res = await app.fetch(
      new Request("http://localhost/internal/songs/add", {
        method: "POST",
        headers,
        body: JSON.stringify({
          session_id: sessionId,
          youtube_url: `https://www.youtube.com/watch?v=${uniqueId}`,
        }),
      }),
    );

    global.fetch = prevFetch;

    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: { genre: string | null } };
    expect(body.success).toBe(true);
    expect(body.data.genre).toBe("rock");
  });
```

**Step 2: Run test to verify it fails**

Run: `bun test packages/server/src/routes/songs.test.ts`
Expected: FAIL — `genre` is `null` because `addSongCore` still uses inline oEmbed

**Step 3: Update `addSongCore` in `add-song.ts`**

Replace the oEmbed section (lines 77-94) with:

```typescript
  // Fetch video metadata (Data API with oEmbed fallback)
  const metadata = await fetchVideoMetadata(youtubeId);
  if (!metadata) {
    return { success: false, error: "Video not found or unavailable", status: 400 };
  }

  const title = metadata.title;
  const thumbnailUrl = metadata.thumbnail_url;

  // Detect genre from tags (match against known genres, case-insensitive)
  const detectedGenre =
    input.genre ??
    metadata.tags.find((tag) =>
      DEFAULT_GENRE_LIST.some((g) => g.toLowerCase() === tag.toLowerCase()),
    ) ??
    null;

  // Check blocked genres (user-provided or auto-detected)
  if (detectedGenre) {
    const blockedGenre = db
      .prepare("SELECT genre FROM blocked_genres WHERE LOWER(genre) = LOWER(?1)")
      .get(detectedGenre) as { genre: string } | null;
    if (blockedGenre) {
      return { success: false, error: "Songs of this genre are not allowed", status: 409 };
    }
  }
```

Also update the INSERT to include genre:

```typescript
  const song = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, thumbnail_url, added_by, date, genre)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
       RETURNING *`,
    )
    .get(input.youtube_url, youtubeId, title, thumbnailUrl, slackId, today, detectedGenre) as Song;
```

Add these imports at the top:

```typescript
import { DEFAULT_GENRE_LIST } from "@music-player/shared";
import { fetchVideoMetadata } from "./youtube.js";
```

Remove the old blocked genre check (lines 60-67) since the new code handles it after genre detection.

**Step 4: Run tests**

Run: `bun test packages/server/src/routes/songs.test.ts`
Expected: All tests PASS

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 6: Commit**

```bash
git add packages/server/src/lib/add-song.ts
git commit -m "feat: use fetchVideoMetadata in addSongCore with genre auto-detection"
```

---

### Task 5: Add duration to playlist response types and queries

**Files:**
- Modify: `packages/shared/src/types.ts` — add `duration_seconds` to `PlaylistSong` and `NowPlaying`
- Modify: `packages/server/src/routes/internal.ts` — update SQL queries for playlist/now-playing to include duration
- Modify: `packages/shared/src/types.ts` — add `duration_seconds` to `Song`

**Step 1: Add `duration_seconds` to shared types**

In `packages/shared/src/types.ts`, add `duration_seconds` field to these interfaces:

```typescript
// In Song interface, after genre field:
  duration_seconds: number | null;

// In PlaylistSong interface, after created_at:
  duration_seconds: number | null;

// In NowPlaying interface, after vote_count:
  duration_seconds: number | null;
```

**Step 2: Update the song INSERT in `add-song.ts` to include `duration_seconds`**

```typescript
  const song = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, thumbnail_url, added_by, date, genre, duration_seconds)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
       RETURNING *`,
    )
    .get(input.youtube_url, youtubeId, title, thumbnailUrl, slackId, today, detectedGenre, metadata.duration_seconds) as Song;
```

**Step 3: Add `duration_seconds` column to the database**

Add migration in `packages/server/src/lib/db.ts` (use the existing migration pattern in the file):

```sql
ALTER TABLE songs ADD COLUMN duration_seconds INTEGER;
```

Look at how the existing db.ts handles migrations — add this as the next migration.

**Step 4: Update playlist SQL queries**

In `packages/server/src/routes/internal.ts`, find the `/playlist/today` query and add `s.duration_seconds` to the SELECT columns.

Similarly update the `/playlist/now-playing` query to include `s.duration_seconds`.

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 6: Commit**

```bash
git add packages/shared/src/types.ts packages/server/src/lib/add-song.ts packages/server/src/lib/db.ts packages/server/src/routes/internal.ts
git commit -m "feat: add duration_seconds to song types and queries"
```

---

### Task 6: Display duration in playlist queue UI

**Files:**
- Modify: `packages/web/src/routes/_app/index.tsx` (or wherever the playlist queue is rendered)

**Step 1: Find the playlist queue component**

Search for where `PlaylistSong` is rendered in the web package. Look for the queue/playlist display.

**Step 2: Add a duration formatter utility**

Add to `packages/web/src/lib/format.ts` (or create it if it doesn't exist):

```typescript
export function formatDuration(seconds: number | null): string {
  if (seconds === null) return "-:--";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}
```

**Step 3: Use `formatDuration` in the queue display**

Where the playlist songs are rendered, replace the hardcoded `-:--` (if it exists) or add the duration display using:

```tsx
<span className="font-mono text-xs text-text-muted">
  {formatDuration(song.duration_seconds)}
</span>
```

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 5: Commit**

```bash
git add packages/web/src/lib/format.ts packages/web/src/routes/_app/index.tsx
git commit -m "feat: display song duration in playlist queue"
```

---

### Task 7: Final verification

**Step 1: Run all server tests**

Run: `bun test packages/server/src`
Expected: All tests PASS

**Step 2: Type-check all packages**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 3: Lint all packages**

Run: `pnpm lint`
Expected: No errors

**Step 4: Manual test checklist**

1. Set `YOUTUBE_API_KEY` in `.env`
2. Start both servers: `pnpm dev`
3. Go to `/add`, paste an embeddable YouTube URL → preview shows, Add button enabled
4. Paste a non-embeddable YouTube URL → error message shows, Add button disabled
5. Remove `YOUTUBE_API_KEY` from `.env`, restart → preview works via oEmbed fallback (no embeddability check)
6. Check playlist queue shows duration for newly added songs
