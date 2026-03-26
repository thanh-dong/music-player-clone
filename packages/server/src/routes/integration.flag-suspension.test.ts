import { beforeEach, describe, expect, it } from "bun:test";
import { FLAG_THRESHOLD } from "@music-player/shared";

const { default: app } = await import("../index.js");
const { default: db } = await import("../lib/db.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

function seedUser(slackId: string): void {
  db.prepare(
    "INSERT OR IGNORE INTO users (slack_id, display_name, is_admin) VALUES (?1, ?2, 0)",
  ).run(slackId, "Test User");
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

async function seedSong(addedBy: string): Promise<number> {
  const { todayHCM } = await import("../lib/time.js");
  const youtubeId = `yt-${crypto.randomUUID().slice(0, 8)}`;
  const result = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date, status)
       VALUES (?1, ?2, ?3, ?4, ?5, 'active') RETURNING id`,
    )
    .get(
      `https://youtube.com/watch?v=${youtubeId}`,
      youtubeId,
      "Flaggable Song",
      addedBy,
      todayHCM(),
    ) as { id: number };
  return result.id;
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

function getSongStatus(songId: number): string {
  const row = db.prepare("SELECT status FROM songs WHERE id = ?1").get(songId) as {
    status: string;
  } | null;
  return row?.status ?? "";
}

describe("Integration: flag suspension", () => {
  let songOwnerId: string;
  let songId: number;

  beforeEach(async () => {
    songOwnerId = `FLAG-OWNER-${crypto.randomUUID()}`;
    seedUser(songOwnerId);
    createSession(songOwnerId);
    songId = await seedSong(songOwnerId);
  });

  it(`suspends a song after ${FLAG_THRESHOLD} different users flag it`, async () => {
    // Verify song starts as active
    expect(getSongStatus(songId)).toBe("active");

    // Have FLAG_THRESHOLD different users flag the song
    for (let i = 0; i < FLAG_THRESHOLD; i++) {
      const flaggerId = `FLAGGER-${i}-${crypto.randomUUID()}`;
      seedUser(flaggerId);
      const flaggerSession = createSession(flaggerId);

      const res = await post("/songs/flag", {
        session_id: flaggerSession,
        song_id: songId,
        reason: `Flag reason ${i}`,
      });

      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        success: boolean;
        data: { flag_count: number; suspended: boolean };
      };
      expect(body.success).toBe(true);

      if (i < FLAG_THRESHOLD - 1) {
        // Before threshold, song should remain active
        expect(body.data.suspended).toBe(false);
        expect(getSongStatus(songId)).toBe("active");
      } else {
        // At threshold, song should be suspended
        expect(body.data.suspended).toBe(true);
        expect(getSongStatus(songId)).toBe("suspended");
      }
    }

    // Final verification
    expect(getSongStatus(songId)).toBe("suspended");

    // Verify flag count in DB
    const flagCount = db
      .prepare("SELECT COUNT(*) as count FROM flags WHERE song_id = ?1")
      .get(songId) as { count: number };
    expect(flagCount.count).toBe(FLAG_THRESHOLD);
  });

  it("does not suspend a song when flags are below threshold", async () => {
    // Flag with (FLAG_THRESHOLD - 1) users
    for (let i = 0; i < FLAG_THRESHOLD - 1; i++) {
      const flaggerId = `FLAGGER-SUB-${i}-${crypto.randomUUID()}`;
      seedUser(flaggerId);
      const flaggerSession = createSession(flaggerId);

      await post("/songs/flag", {
        session_id: flaggerSession,
        song_id: songId,
      });
    }

    expect(getSongStatus(songId)).toBe("active");
  });
});
