import { beforeEach, describe, expect, it } from "bun:test";
import { DAILY_SONG_LIMIT } from "@music-player/shared";

const { default: app } = await import("../index.js");
const { default: db } = await import("../lib/db.js");
const { todayHCM } = await import("../lib/time.js");
const { updateStreaks } = await import("../lib/reset-scheduler.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

function seedUser(slackId: string, displayName = "Test User"): void {
  db.prepare(
    "INSERT OR IGNORE INTO users (slack_id, display_name, is_admin) VALUES (?1, ?2, 0)",
  ).run(slackId, displayName);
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

function seedSong(addedBy: string, date: string): number {
  const youtubeId = `yt-${crypto.randomUUID().slice(0, 8)}`;
  const result = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date, status) VALUES (?1, ?2, ?3, ?4, ?5, 'active') RETURNING id`,
    )
    .get(
      `https://youtube.com/watch?v=${youtubeId}`,
      youtubeId,
      "Reset Test Song",
      addedBy,
      date,
    ) as { id: number };
  return result.id;
}

function seedVote(songId: number, userId: string): void {
  db.prepare("INSERT OR IGNORE INTO votes (song_id, user_id) VALUES (?1, ?2)").run(songId, userId);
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

describe("Integration: daily reset boundary", () => {
  let user1Id: string;
  let user2Id: string;
  let user1Session: string;

  beforeEach(() => {
    user1Id = `RESET-U1-${crypto.randomUUID()}`;
    user2Id = `RESET-U2-${crypto.randomUUID()}`;
    seedUser(user1Id, "Reset User 1");
    seedUser(user2Id, "Reset User 2");
    user1Session = createSession(user1Id);
  });

  it("songs archived to history with vote snapshot", async () => {
    const today = todayHCM();

    // Seed 2 songs for today
    const song1Id = seedSong(user1Id, today);
    const song2Id = seedSong(user2Id, today);

    // Seed votes: user2 votes for song1, user1 votes for song2
    seedVote(song1Id, user1Id);
    seedVote(song1Id, user2Id);
    seedVote(song2Id, user2Id);

    // Manually archive: query the songs snapshot
    const rows = db
      .prepare(
        `SELECT s.id, s.youtube_id, s.title, s.thumbnail_url, u.display_name AS added_by_name, COUNT(v.user_id) AS vote_count, s.created_at
         FROM songs s LEFT JOIN votes v ON v.song_id = s.id JOIN users u ON u.slack_id = s.added_by
         WHERE s.date = ?1 AND s.status = 'active' GROUP BY s.id ORDER BY vote_count DESC, s.played ASC, s.created_at ASC`,
      )
      .all(today) as Array<{
      id: number;
      youtube_id: string;
      title: string;
      thumbnail_url: string | null;
      added_by_name: string;
      vote_count: number;
      created_at: string;
    }>;

    // Use a unique but valid YYYY-MM-DD archive date so we don't collide with other tests
    const day = String(Math.floor(Math.random() * 28) + 1).padStart(2, "0");
    const archiveDate = `2020-01-${day}`;
    db.prepare("INSERT OR REPLACE INTO history (date, snapshot) VALUES (?1, ?2)").run(
      archiveDate,
      JSON.stringify(rows),
    );

    // Verify via the history/date endpoint
    const res = await post("/history/date", { date: archiveDate, session_id: user1Session });
    expect(res.status).toBe(200);

    const body = (await res.json()) as {
      success: boolean;
      data: {
        date: string;
        songs: Array<{
          rank: number;
          title: string;
          vote_count: number;
          added_by_name: string;
        }>;
      };
    };
    expect(body.success).toBe(true);
    expect(body.data.songs.length).toBe(2);

    // Song1 has 2 votes, song2 has 1 vote => song1 should be ranked first
    expect(body.data.songs[0].rank).toBe(1);
    expect(body.data.songs[0].vote_count).toBe(2);
    expect(body.data.songs[0].added_by_name).toBe("Reset User 1");
    expect(body.data.songs[1].rank).toBe(2);
    expect(body.data.songs[1].vote_count).toBe(1);
    expect(body.data.songs[1].added_by_name).toBe("Reset User 2");
  });

  it("streaks incremented for active users, reset for inactive", () => {
    const testDate = "2025-03-01";
    const yesterday = "2025-02-28";

    // Seed a song for user1 on testDate (makes user1 active)
    seedSong(user1Id, testDate);

    // Set user1's streak_days to 3 and last_active_date to yesterday
    db.prepare("UPDATE users SET streak_days = 3, last_active_date = ?1 WHERE slack_id = ?2").run(
      yesterday,
      user1Id,
    );

    // Set user2's streak_days to 5 and last_active_date to some old date (inactive)
    db.prepare("UPDATE users SET streak_days = 5, last_active_date = ?1 WHERE slack_id = ?2").run(
      "2025-01-15",
      user2Id,
    );

    // Run updateStreaks for testDate
    updateStreaks(testDate);

    // Verify user1: streak incremented from 3 to 4, last_active_date = testDate
    const user1Row = db
      .prepare("SELECT streak_days, last_active_date FROM users WHERE slack_id = ?1")
      .get(user1Id) as { streak_days: number; last_active_date: string };
    expect(user1Row.streak_days).toBe(4);
    expect(user1Row.last_active_date).toBe(testDate);

    // Verify user2: streak reset to 0 (inactive, no songs on testDate)
    const user2Row = db
      .prepare("SELECT streak_days, last_active_date FROM users WHERE slack_id = ?1")
      .get(user2Id) as { streak_days: number; last_active_date: string | null };
    expect(user2Row.streak_days).toBe(0);
  });

  it("queue clears after reset (songs from previous day not in today playlist)", async () => {
    const yesterday = "2024-12-31";

    // Seed songs for yesterday's date
    const yesterdaySong1 = seedSong(user1Id, yesterday);
    const yesterdaySong2 = seedSong(user2Id, yesterday);

    // Request today's playlist
    const res = await post("/playlist/today", { session_id: user1Session });
    expect(res.status).toBe(200);

    const body = (await res.json()) as {
      success: boolean;
      data: { songs: Array<{ id: number }> };
    };
    expect(body.success).toBe(true);

    // Yesterday's songs should not appear in today's playlist
    const songIds = body.data.songs.map((s) => s.id);
    expect(songIds.includes(yesterdaySong1)).toBe(false);
    expect(songIds.includes(yesterdaySong2)).toBe(false);
  });

  it("history endpoint returns archived songs correctly", async () => {
    const testDate = `2024-06-${String(Math.floor(Math.random() * 28) + 1).padStart(2, "0")}`;
    const snapshot = [
      {
        id: 1,
        youtube_id: "abc123",
        title: "Top Song",
        thumbnail_url: "https://example.com/thumb1.jpg",
        added_by_name: "Alice",
        vote_count: 5,
        created_at: "2024-06-15T10:00:00Z",
      },
      {
        id: 2,
        youtube_id: "def456",
        title: "Runner Up",
        thumbnail_url: "https://example.com/thumb2.jpg",
        added_by_name: "Bob",
        vote_count: 3,
        created_at: "2024-06-15T10:05:00Z",
      },
    ];

    // Insert a known snapshot
    db.prepare("INSERT OR REPLACE INTO history (date, snapshot) VALUES (?1, ?2)").run(
      testDate,
      JSON.stringify(snapshot),
    );

    // Fetch via endpoint
    const res = await post("/history/date", { date: testDate, session_id: user1Session });
    expect(res.status).toBe(200);

    const body = (await res.json()) as {
      success: boolean;
      data: {
        date: string;
        songs: Array<{
          rank: number;
          youtube_id: string;
          title: string;
          thumbnail_url: string | null;
          added_by_name: string;
          vote_count: number;
        }>;
      };
    };
    expect(body.success).toBe(true);
    expect(body.data.date).toBe(testDate);
    expect(body.data.songs.length).toBe(2);

    expect(body.data.songs[0].rank).toBe(1);
    expect(body.data.songs[0].title).toBe("Top Song");
    expect(body.data.songs[0].vote_count).toBe(5);
    expect(body.data.songs[0].added_by_name).toBe("Alice");

    expect(body.data.songs[1].rank).toBe(2);
    expect(body.data.songs[1].title).toBe("Runner Up");
    expect(body.data.songs[1].vote_count).toBe(3);
    expect(body.data.songs[1].added_by_name).toBe("Bob");
  });

  it("daily song count resets for new day", async () => {
    const yesterday = "2024-11-30";

    // Seed 5 songs for yesterday (hitting DAILY_SONG_LIMIT)
    for (let i = 0; i < DAILY_SONG_LIMIT; i++) {
      seedSong(user1Id, yesterday);
    }

    // Verify user's today count is 0
    const res = await post("/songs/today-count", { session_id: user1Session });
    expect(res.status).toBe(200);

    const body = (await res.json()) as {
      success: boolean;
      data: { count: number; limit: number };
    };
    expect(body.success).toBe(true);
    expect(body.data.count).toBe(0);
    expect(body.data.limit).toBe(DAILY_SONG_LIMIT);
  });
});
