import { beforeEach, describe, expect, it } from "bun:test";

const { default: app } = await import("../index.js");
const { default: db } = await import("../lib/db.js");
const { buildDailySummary, updateStreaks } = await import("../lib/reset-scheduler.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

function seedUser(slackId: string, displayName: string): void {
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

function seedSong(addedBy: string, date: string, title: string): number {
  const youtubeId = `yt-${crypto.randomUUID().slice(0, 8)}`;
  const result = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date, status)
       VALUES (?1, ?2, ?3, ?4, ?5, 'active') RETURNING id`,
    )
    .get(`https://youtube.com/watch?v=${youtubeId}`, youtubeId, title, addedBy, date) as {
    id: number;
  };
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

describe("Integration: full daily reset archive flow", () => {
  // Use a fixed past date to simulate "yesterday" — the date whose songs get archived
  const archiveDate = "2025-06-15";
  const dayBeforeArchive = "2025-06-14";
  const emptyDate = "2025-06-16";

  let user1Id: string;
  let user2Id: string;
  let user3Id: string;
  let user1Session: string;

  beforeEach(() => {
    user1Id = `FULLRESET-U1-${crypto.randomUUID()}`;
    user2Id = `FULLRESET-U2-${crypto.randomUUID()}`;
    user3Id = `FULLRESET-U3-${crypto.randomUUID()}`;
    seedUser(user1Id, "Alice");
    seedUser(user2Id, "Bob");
    seedUser(user3Id, "Charlie");
    user1Session = createSession(user1Id);
  });

  it("seeds songs, archives snapshot, updates streaks, and serves history correctly", async () => {
    // --- Step 1: Set up streak state ---
    // Alice was active yesterday (consecutive streak of 3)
    db.prepare("UPDATE users SET streak_days = 3, last_active_date = ?1 WHERE slack_id = ?2").run(
      dayBeforeArchive,
      user1Id,
    );
    // Bob was active 2 days ago (gap — streak should reset to 1)
    db.prepare("UPDATE users SET streak_days = 2, last_active_date = ?1 WHERE slack_id = ?2").run(
      "2025-06-12",
      user2Id,
    );
    // Charlie has no songs on archiveDate (inactive — streak should zero)
    db.prepare("UPDATE users SET streak_days = 5, last_active_date = ?1 WHERE slack_id = ?2").run(
      dayBeforeArchive,
      user3Id,
    );

    // --- Step 2: Seed 3 songs on archiveDate with votes ---
    const song1Id = seedSong(user1Id, archiveDate, "Top Hit");
    const song2Id = seedSong(user1Id, archiveDate, "Runner Up");
    const song3Id = seedSong(user2Id, archiveDate, "Third Place");

    // song1: 3 votes (user1 + user2 + user3)
    seedVote(song1Id, user1Id);
    seedVote(song1Id, user2Id);
    seedVote(song1Id, user3Id);

    // song2: 1 vote (user1)
    seedVote(song2Id, user1Id);

    // song3: 2 votes (user2 + user3)
    seedVote(song3Id, user2Id);
    seedVote(song3Id, user3Id);

    // Set sort_position on song2 to verify it gets cleared
    db.prepare("UPDATE songs SET sort_position = 1 WHERE id = ?1").run(song2Id);

    // --- Step 3: Verify buildDailySummary returns correct recap ---
    const summary = buildDailySummary(archiveDate);
    expect(summary).not.toBeNull();
    expect(summary).toContain("Top Hit"); // top song by votes
    expect(summary).toContain("3 votes"); // song1 has 3 votes
    expect(summary).toContain("3 songs"); // total songs
    expect(summary).toContain("Alice"); // most active (2 songs vs Bob's 1)

    // buildDailySummary for a date with no songs returns null (the original bug)
    const emptySummary = buildDailySummary(emptyDate);
    expect(emptySummary).toBeNull();

    // --- Step 4: Run archive query (same SQL as runDailyReset) ---
    type SnapshotRow = {
      id: number;
      youtube_id: string;
      title: string;
      thumbnail_url: string | null;
      added_by_name: string;
      vote_count: number;
      created_at: string;
    };

    const rows = db
      .prepare(
        `SELECT s.id, s.youtube_id, s.title, s.thumbnail_url,
                u.display_name AS added_by_name,
                COUNT(v.user_id) AS vote_count,
                s.created_at
         FROM songs s
         LEFT JOIN votes v ON v.song_id = s.id
         JOIN users u ON u.slack_id = s.added_by
         WHERE s.date = ?1 AND s.status = 'active'
         GROUP BY s.id
         ORDER BY vote_count DESC, s.played ASC, s.created_at ASC`,
      )
      .all(archiveDate) as SnapshotRow[];

    expect(rows.length).toBe(3);
    expect(rows[0].title).toBe("Top Hit");
    expect(rows[0].vote_count).toBe(3);
    expect(rows[1].title).toBe("Third Place");
    expect(rows[1].vote_count).toBe(2);
    expect(rows[2].title).toBe("Runner Up");
    expect(rows[2].vote_count).toBe(1);

    // Insert into history (same as runDailyReset)
    db.prepare("INSERT OR REPLACE INTO history (date, snapshot) VALUES (?1, ?2)").run(
      archiveDate,
      JSON.stringify(rows),
    );

    // --- Step 5: Clear sort_position (same as runDailyReset) ---
    db.prepare("UPDATE songs SET sort_position = NULL WHERE date = ?1").run(archiveDate);

    const sortRow = db.prepare("SELECT sort_position FROM songs WHERE id = ?1").get(song2Id) as {
      sort_position: number | null;
    };
    expect(sortRow.sort_position).toBeNull();

    // --- Step 6: Update streaks ---
    updateStreaks(archiveDate);

    // Alice: active on archiveDate + last_active was dayBefore → streak 3→4
    const aliceRow = db
      .prepare("SELECT streak_days, last_active_date FROM users WHERE slack_id = ?1")
      .get(user1Id) as { streak_days: number; last_active_date: string };
    expect(aliceRow.streak_days).toBe(4);
    expect(aliceRow.last_active_date).toBe(archiveDate);

    // Bob: active on archiveDate but last_active was 2025-06-12 (gap) → streak reset to 1
    const bobRow = db
      .prepare("SELECT streak_days, last_active_date FROM users WHERE slack_id = ?1")
      .get(user2Id) as { streak_days: number; last_active_date: string };
    expect(bobRow.streak_days).toBe(1);
    expect(bobRow.last_active_date).toBe(archiveDate);

    // Charlie: no songs on archiveDate → streak zeroed
    const charlieRow = db
      .prepare("SELECT streak_days, last_active_date FROM users WHERE slack_id = ?1")
      .get(user3Id) as { streak_days: number; last_active_date: string | null };
    expect(charlieRow.streak_days).toBe(0);

    // --- Step 7: Verify history endpoint returns correct snapshot ---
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
    expect(body.data.date).toBe(archiveDate);
    expect(body.data.songs.length).toBe(3);

    // Ranked by vote count: Top Hit (3) > Third Place (2) > Runner Up (1)
    expect(body.data.songs[0].rank).toBe(1);
    expect(body.data.songs[0].title).toBe("Top Hit");
    expect(body.data.songs[0].vote_count).toBe(3);
    expect(body.data.songs[0].added_by_name).toBe("Alice");

    expect(body.data.songs[1].rank).toBe(2);
    expect(body.data.songs[1].title).toBe("Third Place");
    expect(body.data.songs[1].vote_count).toBe(2);
    expect(body.data.songs[1].added_by_name).toBe("Bob");

    expect(body.data.songs[2].rank).toBe(3);
    expect(body.data.songs[2].title).toBe("Runner Up");
    expect(body.data.songs[2].vote_count).toBe(1);
    expect(body.data.songs[2].added_by_name).toBe("Alice");
  });
});
