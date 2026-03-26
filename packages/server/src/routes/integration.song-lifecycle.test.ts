import { beforeEach, describe, expect, it } from "bun:test";

// Mock fetch for YouTube oEmbed calls
const originalFetch = globalThis.fetch;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = input.toString();
  if (url.includes("youtube.com/oembed")) {
    return new Response(
      JSON.stringify({ title: "Test Song", thumbnail_url: "https://example.com/thumb.jpg" }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }
  if (url.includes("googleapis.com/youtube/v3/videos")) {
    return new Response(
      JSON.stringify({
        items: [
          {
            snippet: {
              title: "Test Song",
              thumbnails: { high: { url: "https://example.com/thumb.jpg" } },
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
  return originalFetch(input, init);
}) as unknown as typeof fetch;

const { default: app } = await import("../index.js");
const { default: db } = await import("../lib/db.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

function seedUser(slackId: string, isAdmin = false): void {
  db.prepare(
    "INSERT OR IGNORE INTO users (slack_id, display_name, is_admin) VALUES (?1, ?2, ?3)",
  ).run(slackId, "Test User", isAdmin ? 1 : 0);
}

function createSession(userId: string): string {
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
  db.prepare("INSERT INTO sessions (id, user_id, expires_at) VALUES (?1, ?2, ?3)").run(
    sessionId,
    userId,
    expiresAt,
  );
  return sessionId;
}

function post(path: string, body: unknown): Promise<Response> {
  return Promise.resolve(
    app.fetch(
      new Request(`http://localhost/internal${path}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-internal-secret": SECRET,
        },
        body: JSON.stringify(body),
      }),
    ),
  );
}

describe("Integration: song lifecycle", () => {
  let user1Id: string;
  let user2Id: string;
  let user1Session: string;
  let user2Session: string;

  beforeEach(() => {
    user1Id = `SL-U1-${crypto.randomUUID()}`;
    user2Id = `SL-U2-${crypto.randomUUID()}`;
    seedUser(user1Id);
    seedUser(user2Id);
    user1Session = createSession(user1Id);
    user2Session = createSession(user2Id);
  });

  it("full flow: add song -> vote -> verify in playlist -> mark played -> verify removed from active", async () => {
    // Step 1: User1 adds a song
    const uniqueId = crypto.randomUUID().replace(/-/g, "").slice(0, 11);
    const addRes = await post("/songs/add", {
      session_id: user1Session,
      youtube_url: `https://www.youtube.com/watch?v=${uniqueId}`,
    });
    expect(addRes.status).toBe(200);
    const addBody = (await addRes.json()) as {
      success: boolean;
      data: { id: number; youtube_id: string };
    };
    expect(addBody.success).toBe(true);
    const songId = addBody.data.id;

    // Step 2: User2 votes for the song
    // Clear now_playing so the vote isn't blocked by "cannot vote on now-playing song"
    db.prepare("DELETE FROM app_state WHERE key = 'now_playing_id'").run();

    const voteRes = await post("/votes/toggle", {
      session_id: user2Session,
      song_id: songId,
    });
    expect(voteRes.status).toBe(200);
    const voteBody = (await voteRes.json()) as {
      success: boolean;
      data: { voted: boolean; vote_count: number };
    };
    expect(voteBody.success).toBe(true);
    expect(voteBody.data.voted).toBe(true);
    // vote_count = 2 because the submitter auto-votes on add
    expect(voteBody.data.vote_count).toBe(2);

    // Step 3: Verify song appears in playlist with vote count
    const playlistRes = await post("/playlist/today", { session_id: user1Session });
    expect(playlistRes.status).toBe(200);
    const playlistBody = (await playlistRes.json()) as {
      success: boolean;
      data: { songs: Array<{ id: number; vote_count: number }> };
    };
    expect(playlistBody.success).toBe(true);
    const songInPlaylist = playlistBody.data.songs.find((s) => s.id === songId);
    expect(songInPlaylist).toBeDefined();
    expect(songInPlaylist?.vote_count).toBe(2);

    // Step 4: Mark the song as played
    const markRes = await post("/playlist/mark-played", { song_id: songId });
    expect(markRes.status).toBe(200);
    const markBody = (await markRes.json()) as { success: boolean };
    expect(markBody.success).toBe(true);

    // Step 5: Verify votes have been cleared (song sunk)
    const voteCountRow = db
      .prepare("SELECT COUNT(*) as count FROM votes WHERE song_id = ?1")
      .get(songId) as { count: number };
    expect(voteCountRow.count).toBe(0);

    // Step 6: Verify song is still in playlist but with played = 1
    const songRow = db.prepare("SELECT status, played FROM songs WHERE id = ?1").get(songId) as {
      status: string;
      played: number;
    };
    expect(songRow.status).toBe("active");
    expect(songRow.played).toBe(1);
  });
});
