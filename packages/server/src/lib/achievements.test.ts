// packages/server/src/lib/achievements.test.ts
import { beforeEach, describe, expect, it } from "bun:test";

const { default: db } = await import("./db.js");
const { checkAchievements } = await import("./achievements.js");

function seedUser(slackId: string): void {
  db.prepare(`INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)`).run(
    slackId,
    "Test User",
  );
}

function seedSong(addedBy: string, genre: string | null = null, dateStr?: string): number {
  const { todayHCM } = require("./time.js");
  const date = dateStr ?? todayHCM();
  const youtubeId = `yt-${crypto.randomUUID().slice(0, 8)}`;
  const result = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date, genre)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6) RETURNING id`,
    )
    .get(
      `https://youtube.com/watch?v=${youtubeId}`,
      youtubeId,
      "Test Song",
      addedBy,
      date,
      genre,
    ) as { id: number };
  return result.id;
}

function getAchievements(userId: string, type?: string): Array<{ type: string }> {
  if (type) {
    return db
      .prepare(`SELECT type FROM achievements WHERE user_id = ?1 AND type = ?2`)
      .all(userId, type) as Array<{ type: string }>;
  }
  return db.prepare(`SELECT type FROM achievements WHERE user_id = ?1`).all(userId) as Array<{
    type: string;
  }>;
}

describe("checkAchievements: song_submitted trigger", () => {
  let userId: string;

  beforeEach(() => {
    userId = `U-${crypto.randomUUID()}`;
    seedUser(userId);
    // Clear today's songs and FK dependents so early_bird checks are deterministic
    const { todayHCM } = require("./time.js") as { todayHCM: () => string };
    const today = todayHCM();
    const songIds = db.prepare(`SELECT id FROM songs WHERE date = ?1`).all(today) as Array<{
      id: number;
    }>;
    for (const { id } of songIds) {
      db.prepare(`DELETE FROM votes WHERE song_id = ?1`).run(id);
      db.prepare(`DELETE FROM flags WHERE song_id = ?1`).run(id);
      db.prepare(`DELETE FROM skips WHERE song_id = ?1`).run(id);
    }
    db.prepare(`DELETE FROM songs WHERE date = ?1`).run(today);
  });

  it("awards early_bird to first submitter of the day", async () => {
    seedSong(userId);
    const awarded = await checkAchievements("song_submitted", userId);
    expect(awarded.some((a) => a.type === "early_bird")).toBe(true);
    expect(getAchievements(userId, "early_bird")).toHaveLength(1);
  });

  it("does NOT award early_bird if another user already submitted today", async () => {
    const otherId = `U-${crypto.randomUUID()}`;
    seedUser(otherId);
    seedSong(otherId); // other user submits first
    seedSong(userId); // our user is second
    const awarded = await checkAchievements("song_submitted", userId);
    expect(awarded.some((a) => a.type === "early_bird")).toBe(false);
  });

  it("awards genre_master when user reaches 5 distinct genres", async () => {
    const genres = ["Pop", "Rock", "Jazz", "Metal", "Electronic"];
    for (const g of genres) {
      seedSong(userId, g);
    }
    const awarded = await checkAchievements("song_submitted", userId);
    expect(awarded.some((a) => a.type === "genre_master")).toBe(true);
    expect(getAchievements(userId, "genre_master")).toHaveLength(1);
  });

  it("does NOT award genre_master twice for the same user", async () => {
    const genres = ["Pop", "Rock", "Jazz", "Metal", "Electronic"];
    for (const g of genres) {
      seedSong(userId, g);
    }
    // Pre-insert the achievement
    db.prepare(`INSERT INTO achievements (user_id, type) VALUES (?1, ?2)`).run(
      userId,
      "genre_master",
    );
    const awarded = await checkAchievements("song_submitted", userId);
    expect(awarded.some((a) => a.type === "genre_master")).toBe(false);
    expect(getAchievements(userId, "genre_master")).toHaveLength(1);
  });

  it("does NOT award genre_master with fewer than 5 distinct genres", async () => {
    seedSong(userId, "Pop");
    seedSong(userId, "Rock");
    const awarded = await checkAchievements("song_submitted", userId);
    expect(awarded.some((a) => a.type === "genre_master")).toBe(false);
  });
});

describe("checkAchievements: daily_reset trigger", () => {
  it("awards streak_keeper when user streak_days reaches 5", async () => {
    const userId = `U-${crypto.randomUUID()}`;
    seedUser(userId);
    db.prepare(`UPDATE users SET streak_days = 5 WHERE slack_id = ?1`).run(userId);
    const awarded = await checkAchievements("daily_reset");
    const streakAwards = awarded.filter((a) => a.type === "streak_keeper" && a.user_id === userId);
    expect(streakAwards).toHaveLength(1);
    expect(getAchievements(userId, "streak_keeper")).toHaveLength(1);
  });

  it("does NOT award streak_keeper twice to the same user", async () => {
    const userId = `U-${crypto.randomUUID()}`;
    seedUser(userId);
    db.prepare(`UPDATE users SET streak_days = 5 WHERE slack_id = ?1`).run(userId);
    db.prepare(`INSERT INTO achievements (user_id, type) VALUES (?1, ?2)`).run(
      userId,
      "streak_keeper",
    );
    const awarded = await checkAchievements("daily_reset");
    const streakAwards = awarded.filter((a) => a.type === "streak_keeper" && a.user_id === userId);
    expect(streakAwards).toHaveLength(0);
  });

  it("awards crowd_pleaser to user with most votes on their songs today", async () => {
    const { todayHCM } = await import("./time.js");
    const today = todayHCM();
    const owner1 = `U-${crypto.randomUUID()}`;
    const owner2 = `U-${crypto.randomUUID()}`;
    const voter1 = `UV-${crypto.randomUUID()}`;
    const voter2 = `UV-${crypto.randomUUID()}`;
    for (const id of [owner1, owner2, voter1, voter2]) seedUser(id);

    const song1 = seedSong(owner1, null, today);
    const song2 = seedSong(owner2, null, today);

    // Give song1 (owner1) 2 votes, song2 (owner2) 1 vote
    db.prepare(`INSERT INTO votes (song_id, user_id) VALUES (?1, ?2)`).run(song1, voter1);
    db.prepare(`INSERT INTO votes (song_id, user_id) VALUES (?1, ?2)`).run(song1, voter2);
    db.prepare(`INSERT INTO votes (song_id, user_id) VALUES (?1, ?2)`).run(song2, voter1);

    const awarded = await checkAchievements("daily_reset");
    const crowdAwards = awarded.filter((a) => a.type === "crowd_pleaser");
    expect(crowdAwards.some((a) => a.user_id === owner1)).toBe(true);
    expect(crowdAwards.some((a) => a.user_id === owner2)).toBe(false);
  });

  it("awards hot_streak when 3+ consecutive songs belong to the same user", async () => {
    const { todayHCM } = await import("./time.js");
    const today = todayHCM();
    const userId = `U-${crypto.randomUUID()}`;
    const otherId = `U-${crypto.randomUUID()}`;
    const voter = `UV-${crypto.randomUUID()}`;
    for (const id of [userId, otherId, voter]) seedUser(id);

    // userId submits 3 songs, all get more votes than otherId's song
    const s1 = seedSong(userId, null, today);
    const s2 = seedSong(userId, null, today);
    const s3 = seedSong(userId, null, today);
    const _s4 = seedSong(otherId, null, today);

    // Give s1, s2, s3 each 3 votes and s4 zero → they rank 1,2,3
    for (const sid of [s1, s2, s3]) {
      db.prepare(`INSERT INTO votes (song_id, user_id) VALUES (?1, ?2)`).run(sid, voter);
    }

    const awarded = await checkAchievements("daily_reset");
    const hotAwards = awarded.filter((a) => a.type === "hot_streak" && a.user_id === userId);
    expect(hotAwards.length).toBeGreaterThan(0);
  });
});

describe("checkAchievements: weekly_reset trigger", () => {
  it("awards dj_of_week to the user with the most points earned this week", async () => {
    const { todayHCM } = await import("./time.js");
    const today = todayHCM();
    const userId = `U-${crypto.randomUUID()}`;
    const otherId = `U-${crypto.randomUUID()}`;
    for (const id of [userId, otherId]) seedUser(id);

    // Give userId more point events this week (use large delta to beat any residual DB data)
    db.prepare(
      `INSERT INTO point_events (user_id, delta, reason, created_at) VALUES (?1, 9999, 'song_submitted', ?2)`,
    ).run(userId, `${today}T00:00:00Z`);
    db.prepare(
      `INSERT INTO point_events (user_id, delta, reason, created_at) VALUES (?1, 5, 'vote_received', ?2)`,
    ).run(otherId, `${today}T00:00:00Z`);

    const awarded = await checkAchievements("weekly_reset");
    const djAwards = awarded.filter((a) => a.type === "dj_of_week");
    expect(djAwards.some((a) => a.user_id === userId)).toBe(true);
  });
});
