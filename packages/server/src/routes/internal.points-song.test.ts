import { beforeEach, describe, expect, it } from "bun:test";

// Mock oEmbed so the route can complete without a real network call.
const originalFetch = globalThis.fetch;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = input.toString();
  if (url.includes("youtube.com/oembed")) {
    return new Response(
      JSON.stringify({ title: "Test Song", thumbnail_url: "https://example.com/thumb.jpg" }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }
  return originalFetch(input, init);
}) as unknown as typeof fetch;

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

function getUserPoints(slackId: string): number {
  const row = db.prepare(`SELECT points FROM users WHERE slack_id = ?1`).get(slackId) as {
    points: number;
  } | null;
  return row?.points ?? 0;
}

function post(path: string, body: unknown) {
  return app.fetch(
    new Request(`http://localhost/internal${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-internal-secret": SECRET },
      body: JSON.stringify(body),
    }),
  );
}

describe("Points: song submission", () => {
  let userId: string;
  let sessionId: string;

  beforeEach(async () => {
    userId = `UP-SONG-${crypto.randomUUID()}`;
    sessionId = await createSession(userId, "Test User");
  });

  it("awards +5 points when a song is successfully added", async () => {
    const before = getUserPoints(userId);

    const res = await post("/songs/add", {
      session_id: sessionId,
      youtube_url: `https://www.youtube.com/watch?v=test_${crypto.randomUUID().slice(0, 8)}`,
    });

    expect(res.status).toBe(200);
    const after = getUserPoints(userId);
    expect(after - before).toBe(5);
  });
});
