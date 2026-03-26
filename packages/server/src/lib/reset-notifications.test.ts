import { describe, expect, it } from "bun:test";
import db from "./db.js";
import { buildDailySummary } from "./reset-scheduler.js";

function seedUser(slackId: string, name: string): void {
  db.prepare("INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)").run(
    slackId,
    name,
  );
}

function seedSong(slackId: string, title: string, date: string): number {
  const row = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, thumbnail_url, added_by, date)
       VALUES (?1, ?2, ?3, NULL, ?4, ?5) RETURNING id`,
    )
    .get(
      `https://youtube.com/watch?v=${crypto.randomUUID().slice(0, 11)}`,
      crypto.randomUUID().slice(0, 11),
      title,
      slackId,
      date,
    ) as { id: number };
  return row.id;
}

function addVote(songId: number, voterId: string): void {
  db.prepare("INSERT OR IGNORE INTO votes (song_id, user_id) VALUES (?1, ?2)").run(songId, voterId);
}

describe("buildDailySummary", () => {
  it("returns null when no songs today", () => {
    const result = buildDailySummary("1990-01-01");
    expect(result).toBeNull();
  });

  it("returns correct summary text with top song and most active user", () => {
    // Use a UUID-derived unique date to avoid collision with other test runs sharing the in-memory DB
    const date = `test-${crypto.randomUUID()}`;
    const aliceId = `U-summary-a-${crypto.randomUUID()}`;
    const bobId = `U-summary-b-${crypto.randomUUID()}`;
    const charlieId = `U-summary-c-${crypto.randomUUID()}`;
    seedUser(aliceId, "Alice");
    seedUser(bobId, "Bob");
    seedUser(charlieId, "Charlie");

    const song1 = seedSong(aliceId, "Top Song", date);
    const song2 = seedSong(aliceId, "Second Song", date);
    seedSong(bobId, "Bob Song", date);

    addVote(song1, bobId);
    addVote(song1, charlieId);
    addVote(song2, bobId);

    const text = buildDailySummary(date);
    expect(text).not.toBeNull();
    expect(text).toContain("Top Song");
    expect(text).toContain("2 votes");
    expect(text).toContain("3 songs");
    expect(text).toContain("Alice"); // most active (2 songs)
  });
});
