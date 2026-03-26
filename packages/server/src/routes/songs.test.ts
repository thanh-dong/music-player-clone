process.env.YOUTUBE_API_KEY = "test-api-key";

import { beforeEach, describe, expect, it, mock } from "bun:test";
import { DAILY_SONG_LIMIT } from "@music-player/shared";

// Mock fetch for Data API + oEmbed calls
const originalFetch = global.fetch;
const mockFetch = mock(async (url: string | URL | Request, opts?: RequestInit) => {
  const urlStr = url.toString();
  if (urlStr.includes("googleapis.com/youtube/v3/search")) {
    return new Response(
      JSON.stringify({
        items: [
          {
            id: { videoId: "dQw4w9WgXcQ" },
            snippet: {
              title: "Never Gonna Give You Up",
              channelTitle: "Rick Astley",
              thumbnails: { medium: { url: "https://i.ytimg.com/search-medium.jpg" } },
            },
          },
          {
            id: { videoId: "oHg5SJYRHA0" },
            snippet: {
              title: "Alternative Result",
              channelTitle: "Another Channel",
              thumbnails: { default: { url: "https://i.ytimg.com/search-default.jpg" } },
            },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }
  if (
    urlStr.includes("googleapis.com/youtube/v3/videos") &&
    urlStr.includes("part=contentDetails")
  ) {
    return new Response(
      JSON.stringify({
        items: [
          { id: "dQw4w9WgXcQ", contentDetails: { duration: "PT3M33S" } },
          { id: "oHg5SJYRHA0", contentDetails: { duration: "PT3M31S" } },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }
  if (urlStr.includes("googleapis.com/youtube/v3/videos")) {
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
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      },
    );
  }
  // Pass through for non-YouTube requests
  return originalFetch(url, opts);
});

global.fetch = mockFetch as unknown as typeof fetch;

const { default: app } = await import("../index.js");
const { default: db } = await import("../lib/db.js");
const { todayHCM } = await import("../lib/time.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

const headers = {
  "Content-Type": "application/json",
  "x-internal-secret": SECRET,
};

// Helper: Create test user and session, return session_id
async function createTestUserSession(options?: { isAdmin?: boolean }): Promise<{
  sessionId: string;
  userId: string;
}> {
  const isAdmin = options?.isAdmin ?? false;
  const userId = `U_TEST_${crypto.randomUUID()}`;
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();

  db.prepare(
    "INSERT OR IGNORE INTO users (slack_id, display_name, is_admin) VALUES (?1, ?2, ?3)",
  ).run(userId, "Test User", isAdmin ? 1 : 0);
  db.prepare("INSERT INTO sessions (id, user_id, expires_at) VALUES (?1, ?2, ?3)").run(
    sessionId,
    userId,
    expiresAt,
  );

  return { sessionId, userId };
}

async function createTestSession(): Promise<string> {
  const { sessionId } = await createTestUserSession();
  return sessionId;
}

function seedSongForUser(params: {
  userId: string;
  date?: string;
  status?: string;
  played?: number;
}): number {
  const today = params.date ?? todayHCM();
  const youtubeId = crypto.randomUUID().replace(/-/g, "").slice(0, 11);
  const row = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, thumbnail_url, added_by, date, status, played)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
       RETURNING id`,
    )
    .get(
      `https://www.youtube.com/watch?v=${youtubeId}`,
      youtubeId,
      "Seed Song",
      null,
      params.userId,
      today,
      params.status ?? "active",
      params.played ?? 0,
    ) as { id: number };

  return row.id;
}

describe("POST /internal/songs/preview", () => {
  beforeEach(() => {
    mockFetch.mockClear();
  });

  it("returns 400 for missing youtube_url", async () => {
    const res = await app.fetch(
      new Request("http://localhost/internal/songs/preview", {
        method: "POST",
        headers,
        body: JSON.stringify({}),
      }),
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { success: boolean; error: string };
    expect(body.success).toBe(false);
  });

  it("returns 400 for invalid YouTube URL", async () => {
    const res = await app.fetch(
      new Request("http://localhost/internal/songs/preview", {
        method: "POST",
        headers,
        body: JSON.stringify({ youtube_url: "https://example.com/not-youtube" }),
      }),
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { success: boolean; error: string };
    expect(body.success).toBe(false);
    expect(body.error).toContain("Invalid YouTube URL");
  });

  it("returns preview data for a valid embeddable YouTube URL", async () => {
    const res = await app.fetch(
      new Request("http://localhost/internal/songs/preview", {
        method: "POST",
        headers,
        body: JSON.stringify({ youtube_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" }),
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { youtube_id: string; title: string; thumbnail_url: string };
    };
    expect(body.success).toBe(true);
    expect(body.data.youtube_id).toBe("dQw4w9WgXcQ");
    expect(body.data.title).toBe("Test Video");
  });

  it("returns 400 when video is not embeddable", async () => {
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
          JSON.stringify({
            title: "Blocked Video",
            thumbnail_url: "https://i.ytimg.com/vi/blocked/hqdefault.jpg",
          }),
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

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { youtube_id: string; title: string; embeddable: boolean };
    };
    expect(body.success).toBe(true);
    expect(body.data.embeddable).toBe(false);
  });
});

describe("POST /internal/songs/search", () => {
  beforeEach(() => {
    mockFetch.mockClear();
  });

  it("returns search results for text query", async () => {
    const res = await app.fetch(
      new Request("http://localhost/internal/songs/search", {
        method: "POST",
        headers,
        body: JSON.stringify({ query: "never gonna" }),
      }),
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: Array<{
        youtube_id: string;
        youtube_url: string;
        title: string;
        thumbnail_url: string;
        channel: string;
        duration_seconds: number | null;
      }>;
    };

    expect(body.success).toBe(true);
    expect(body.data.length).toBeGreaterThan(0);
    expect(body.data[0]?.youtube_id).toBe("dQw4w9WgXcQ");
    expect(body.data[0]?.youtube_url).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(body.data[0]?.duration_seconds).toBe(213);
  });

  it("returns 503 when YOUTUBE_API_KEY is missing", async () => {
    const { _setActiveKeys } = await import("../lib/youtube.js");
    const previousApiKey = process.env.YOUTUBE_API_KEY;
    process.env.YOUTUBE_API_KEY = "";
    _setActiveKeys([]);

    const res = await app.fetch(
      new Request("http://localhost/internal/songs/search", {
        method: "POST",
        headers,
        body: JSON.stringify({ query: "test query" }),
      }),
    );

    process.env.YOUTUBE_API_KEY = previousApiKey;
    _setActiveKeys([previousApiKey ?? ""]);

    expect(res.status).toBe(503);
    const body = (await res.json()) as { success: boolean; error: string };
    expect(body.success).toBe(false);
    expect(body.error).toContain("YOUTUBE_API_KEY");
  });
});

describe("POST /internal/songs/today-count", () => {
  it("returns count=0 for user with no songs today", async () => {
    const sessionId = await createTestSession();
    const res = await app.fetch(
      new Request("http://localhost/internal/songs/today-count", {
        method: "POST",
        headers,
        body: JSON.stringify({ session_id: sessionId }),
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: { count: number; limit: number } };
    expect(body.success).toBe(true);
    expect(body.data.count).toBe(0);
    expect(body.data.limit).toBe(DAILY_SONG_LIMIT);
  });

  it("counts active songs and played-then-removed songs toward limit", async () => {
    const { sessionId, userId } = await createTestUserSession();
    seedSongForUser({ userId, status: "active", played: 0 }); // counts
    seedSongForUser({ userId, status: "active", played: 1 }); // counts
    seedSongForUser({ userId, status: "removed", played: 1 }); // counts (played then owner-removed)
    seedSongForUser({ userId, status: "removed", played: 0 }); // does NOT count (removed before play)

    const res = await app.fetch(
      new Request("http://localhost/internal/songs/today-count", {
        method: "POST",
        headers,
        body: JSON.stringify({ session_id: sessionId }),
      }),
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: { count: number; limit: number } };
    expect(body.success).toBe(true);
    expect(body.data.count).toBe(3);
  });
});

describe("POST /internal/songs/remove", () => {
  it("allows owner to remove their own unplayed active song", async () => {
    const { sessionId, userId } = await createTestUserSession();
    const songId = seedSongForUser({ userId, status: "active", played: 0 });

    const res = await app.fetch(
      new Request("http://localhost/internal/songs/remove", {
        method: "POST",
        headers,
        body: JSON.stringify({ session_id: sessionId, song_id: songId }),
      }),
    );

    expect(res.status).toBe(200);
    const row = db.prepare("SELECT status FROM songs WHERE id = ?1").get(songId) as {
      status: string;
    };
    expect(row.status).toBe("removed");
  });

  it("rejects removing another user's song", async () => {
    const { sessionId } = await createTestUserSession();
    const ownerId = `U_OWNER_${crypto.randomUUID()}`;
    db.prepare(
      "INSERT OR IGNORE INTO users (slack_id, display_name, is_admin) VALUES (?1, ?2, 0)",
    ).run(ownerId, "Owner");
    const songId = seedSongForUser({ userId: ownerId, status: "active", played: 0 });

    const res = await app.fetch(
      new Request("http://localhost/internal/songs/remove", {
        method: "POST",
        headers,
        body: JSON.stringify({ session_id: sessionId, song_id: songId }),
      }),
    );

    expect(res.status).toBe(403);
    const body = (await res.json()) as { success: boolean; error: string };
    expect(body.success).toBe(false);
  });

  it("allows owner to remove a played song", async () => {
    const { sessionId, userId } = await createTestUserSession();
    const songId = seedSongForUser({ userId, status: "active", played: 1 });

    const res = await app.fetch(
      new Request("http://localhost/internal/songs/remove", {
        method: "POST",
        headers,
        body: JSON.stringify({ session_id: sessionId, song_id: songId }),
      }),
    );

    expect(res.status).toBe(200);
    const row = db.prepare("SELECT status FROM songs WHERE id = ?1").get(songId) as {
      status: string;
    };
    expect(row.status).toBe("removed");
  });

  it("rejects removing the currently playing song", async () => {
    const { sessionId, userId } = await createTestUserSession();
    const songId = seedSongForUser({ userId, status: "active", played: 0 });

    db.prepare(
      "INSERT INTO app_state (key, value) VALUES ('now_playing_id', ?1) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ).run(String(songId));

    const res = await app.fetch(
      new Request("http://localhost/internal/songs/remove", {
        method: "POST",
        headers,
        body: JSON.stringify({ session_id: sessionId, song_id: songId }),
      }),
    );

    expect(res.status).toBe(409);
    const row = db.prepare("SELECT status FROM songs WHERE id = ?1").get(songId) as {
      status: string;
    };
    expect(row.status).toBe("active");
  });
});

describe("POST /internal/songs/recent", () => {
  it("returns an empty array when no songs exist", async () => {
    const sessionId = await createTestSession();
    const res = await app.fetch(
      new Request("http://localhost/internal/songs/recent", {
        method: "POST",
        headers,
        body: JSON.stringify({ session_id: sessionId }),
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: unknown[] };
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data)).toBe(true);
  });
});

describe("POST /internal/songs/add", () => {
  it("returns 400 without session_id", async () => {
    const res = await app.fetch(
      new Request("http://localhost/internal/songs/add", {
        method: "POST",
        headers,
        body: JSON.stringify({}),
      }),
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(false);
  });

  it("returns 400 for invalid YouTube URL", async () => {
    const sessionId = await createTestSession();
    const res = await app.fetch(
      new Request("http://localhost/internal/songs/add", {
        method: "POST",
        headers,
        body: JSON.stringify({
          session_id: sessionId,
          youtube_url: "https://example.com/not-youtube",
        }),
      }),
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { success: boolean; error: string };
    expect(body.success).toBe(false);
    expect(body.error).toContain("Invalid YouTube URL");
  });

  it("successfully adds a song with valid YouTube URL", async () => {
    const sessionId = await createTestSession();
    // Use a unique YouTube ID per test run to avoid duplicate detection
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
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { id: number; youtube_id: string; title: string };
    };
    expect(body.success).toBe(true);
    expect(body.data.youtube_id).toBe(uniqueId);
    expect(body.data.title).toBe("Test Video");
  });

  it("stores genre when Data API returns category and tags", async () => {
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
          JSON.stringify({
            title: "Rock Song",
            thumbnail_url: "https://i.ytimg.com/vi/rock/hqdefault.jpg",
          }),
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
    expect(body.data.genre).toBe("Rock");
  });
});

describe("POST /internal/admin/songs/import-playlist", () => {
  it("returns 403 for non-admin users", async () => {
    const sessionId = await createTestSession();
    const res = await app.fetch(
      new Request("http://localhost/internal/admin/songs/import-playlist", {
        method: "POST",
        headers,
        body: JSON.stringify({
          session_id: sessionId,
          playlist_url: "https://www.youtube.com/playlist?list=PL1234567890",
        }),
      }),
    );

    expect(res.status).toBe(403);
  });

  it("imports available videos and skips unavailable playlist entries", async () => {
    const { sessionId, userId } = await createTestUserSession({ isAdmin: true });
    const firstVideoId = crypto.randomUUID().replace(/-/g, "").slice(0, 11);
    const secondVideoId = crypto.randomUUID().replace(/-/g, "").slice(0, 11);

    const previousFetch = global.fetch;
    global.fetch = mock(async (url: string | URL | Request, opts?: RequestInit) => {
      const urlStr = url.toString();

      if (urlStr.includes("googleapis.com/youtube/v3/playlistItems")) {
        return new Response(
          JSON.stringify({
            items: [
              { snippet: { title: "Valid song 1", resourceId: { videoId: firstVideoId } } },
              { snippet: { title: "Deleted video" } },
              { snippet: { title: "Private video", resourceId: { videoId: "aaaaaaaaaaa" } } },
              { snippet: { title: "Valid song 2", resourceId: { videoId: secondVideoId } } },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (urlStr.includes("googleapis.com/youtube/v3/videos")) {
        const videoId = new URL(urlStr).searchParams.get("id") ?? "fallback0000";
        return new Response(
          JSON.stringify({
            items: [
              {
                snippet: {
                  title: `Imported ${videoId}`,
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

      return previousFetch(url, opts);
    }) as unknown as typeof fetch;

    const res = await app.fetch(
      new Request("http://localhost/internal/admin/songs/import-playlist", {
        method: "POST",
        headers,
        body: JSON.stringify({
          session_id: sessionId,
          playlist_url: "https://www.youtube.com/playlist?list=PL1234567890",
        }),
      }),
    );

    global.fetch = previousFetch;

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: {
        imported_count: number;
        skipped_unavailable_count: number;
        skipped_existing_count: number;
        skipped_failed_count: number;
      };
    };

    expect(body.success).toBe(true);
    expect(body.data.imported_count).toBe(2);
    expect(body.data.skipped_unavailable_count).toBe(2);
    expect(body.data.skipped_existing_count).toBe(0);
    expect(body.data.skipped_failed_count).toBe(0);

    const db = (await import("../lib/db.js")).default;
    const songsForUser = db
      .prepare("SELECT COUNT(*) as count FROM songs WHERE added_by = ?1")
      .get(userId) as { count: number };

    expect(songsForUser.count).toBe(2);
  });
});
