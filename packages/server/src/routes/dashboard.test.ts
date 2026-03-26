import { describe, expect, it } from "bun:test";
import { DAILY_SONG_LIMIT } from "@music-player/shared";
import { honoApp as app } from "../index.js";
import db from "../lib/db.js";

const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

function createTestSession(): string {
  const userId = `U_TEST_${crypto.randomUUID()}`;
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
  db.prepare("INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)").run(
    userId,
    "Test User",
  );
  db.prepare("INSERT INTO sessions (id, user_id, expires_at) VALUES (?1, ?2, ?3)").run(
    sessionId,
    userId,
    expiresAt,
  );
  return sessionId;
}

describe("POST /internal/dashboard/stats", () => {
  it("returns stats shape with valid session", async () => {
    const sessionId = createTestSession();
    const res = await app.fetch(
      new Request("http://localhost/internal/dashboard/stats", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Internal-Secret": SECRET,
        },
        body: JSON.stringify({ session_id: sessionId }),
      }),
    );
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
    expect(body.data.user_song_limit).toBe(DAILY_SONG_LIMIT);
    expect(typeof body.data.active_users).toBe("number");
    expect(typeof body.data.queue_length).toBe("number");
  });

  it("returns 403 without secret", async () => {
    const res = await app.fetch(
      new Request("http://localhost/internal/dashboard/stats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
    );
    expect(res.status).toBe(403);
  });
});
