import { beforeEach, describe, expect, it } from "bun:test";
import { getAppState, setAppState } from "../lib/slack-notify.js";

const { default: app } = await import("../index.js");
const { default: db } = await import("../lib/db.js");
const { todayHCM } = await import("../lib/time.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

async function createAdminSession(slackId: string, displayName: string): Promise<string> {
  db.prepare(
    `INSERT OR IGNORE INTO users (slack_id, display_name, is_admin) VALUES (?1, ?2, 1)`,
  ).run(slackId, displayName);

  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
  db.prepare(`INSERT INTO sessions (id, user_id, expires_at) VALUES (?1, ?2, ?3)`).run(
    sessionId,
    slackId,
    expiresAt,
  );

  return sessionId;
}

function seedSong(addedBy: string): number {
  const youtubeId = `yt-${crypto.randomUUID().slice(0, 8)}`;
  const row = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date, status)
       VALUES (?1, ?2, ?3, ?4, ?5, 'active') RETURNING id`,
    )
    .get(
      `https://youtube.com/watch?v=${youtubeId}`,
      youtubeId,
      "Replay Test Song",
      addedBy,
      todayHCM(),
    ) as {
    id: number;
  };

  return row.id;
}

function seedVote(songId: number): void {
  const voterId = `VOTER-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(`INSERT INTO users (slack_id, display_name, is_admin) VALUES (?1, ?2, 0)`).run(
    voterId,
    "Voter",
  );
  db.prepare(`INSERT INTO votes (song_id, user_id) VALUES (?1, ?2)`).run(songId, voterId);
}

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

describe("POST /internal/admin/playlist/play-song", () => {
  let adminId: string;
  let sessionId: string;
  let songId: number;

  beforeEach(async () => {
    adminId = `ADMIN-${crypto.randomUUID()}`;
    sessionId = await createAdminSession(adminId, "Admin User");
    songId = seedSong(adminId);
    setAppState("now_playing_id", "");
  });

  it("allows play when now_playing_id is stale but nothing is streaming", async () => {
    setAppState("now_playing_id", String(songId));

    const res = await post("/admin/playlist/play-song", { session_id: sessionId, song_id: songId });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: { id: number } };
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(songId);
  });

  it("does not allow replay while the same song is still processing", async () => {
    const firstRes = await post("/admin/playlist/play-song", {
      session_id: sessionId,
      song_id: songId,
    });
    expect(firstRes.status).toBe(200);

    const replayRes = await post("/admin/playlist/play-song", {
      session_id: sessionId,
      song_id: songId,
      force_replay: true,
    });

    expect(replayRes.status).toBe(409);
    const body = (await replayRes.json()) as { success: boolean; error: string };
    expect(body.success).toBe(false);
    expect(body.error).toContain("currently processing");
  });

  it("allows switching to a different song while current song is processing", async () => {
    const secondSongId = seedSong(adminId);

    const firstRes = await post("/admin/playlist/play-song", {
      session_id: sessionId,
      song_id: songId,
    });
    expect(firstRes.status).toBe(200);

    const secondRes = await post("/admin/playlist/play-song", {
      session_id: sessionId,
      song_id: secondSongId,
    });

    expect(secondRes.status).toBe(200);
    const body = (await secondRes.json()) as { success: boolean; data: { id: number } };
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(secondSongId);
  });

  it("keeps same-song replay blocked while that song is still processing", async () => {
    const firstRes = await post("/admin/playlist/play-song", {
      session_id: sessionId,
      song_id: songId,
    });
    expect(firstRes.status).toBe(200);

    const duplicateRes = await post("/admin/playlist/play-song", {
      session_id: sessionId,
      song_id: songId,
    });

    expect(duplicateRes.status).toBe(409);
    const body = (await duplicateRes.json()) as { success: boolean; error: string };
    expect(body.success).toBe(false);
    expect(body.error).toContain("currently processing");
  });

  it("clears votes but does not mark previous song as played when manually switching", async () => {
    const firstSongId = songId;
    const secondSongId = seedSong(adminId);
    seedVote(firstSongId);

    setAppState("now_playing_id", String(firstSongId));

    const res = await post("/admin/playlist/play-song", {
      session_id: sessionId,
      song_id: secondSongId,
    });

    expect(res.status).toBe(200);

    const previous = db.prepare(`SELECT played FROM songs WHERE id = ?1`).get(firstSongId) as {
      played: number;
    };
    const voteCount = db
      .prepare(`SELECT COUNT(*) as count FROM votes WHERE song_id = ?1`)
      .get(firstSongId) as { count: number };

    // Manual switch only clears votes; played=1 is reserved for auto-advance
    expect(previous.played).toBe(0);
    expect(voteCount.count).toBe(0);
  });

  it("enables outside-schedule auto-advance when force-playing manually", async () => {
    setAppState("schedule_enabled", "true");

    const res = await post("/admin/playlist/play-song", {
      session_id: sessionId,
      song_id: songId,
      force_outside_schedule: true,
    });

    expect(res.status).toBe(200);
    expect(getAppState("outside_schedule_autoplay")).toBe("true");
  });
});
