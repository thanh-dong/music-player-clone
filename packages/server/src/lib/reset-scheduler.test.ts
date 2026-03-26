import { describe, expect, it } from "bun:test";

const { default: db } = await import("./db.js");
const { updateStreaks } = await import("./reset-scheduler.js");

function seedUser(slackId: string, lastActiveDate: string | null, streakDays: number): void {
  db.prepare(
    `INSERT OR REPLACE INTO users (slack_id, display_name, last_active_date, streak_days)
     VALUES (?1, ?2, ?3, ?4)`,
  ).run(slackId, "Test User", lastActiveDate, streakDays);
}

function seedSong(addedBy: string, dateStr: string): void {
  const youtubeId = `yt-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(
    `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date)
     VALUES (?1, ?2, ?3, ?4, ?5)`,
  ).run(`https://youtube.com/watch?v=${youtubeId}`, youtubeId, "Test Song", addedBy, dateStr);
}

function getUser(slackId: string): { streak_days: number; last_active_date: string | null } | null {
  return db
    .prepare(`SELECT streak_days, last_active_date FROM users WHERE slack_id = ?1`)
    .get(slackId) as { streak_days: number; last_active_date: string | null } | null;
}

describe("updateStreaks", () => {
  const testDate = "2024-01-15";

  it("increments streak when user submitted on the previous day", () => {
    const userId = `U-${crypto.randomUUID()}`;
    seedUser(userId, "2024-01-14", 3);
    seedSong(userId, testDate);
    updateStreaks(testDate);
    const user = getUser(userId);
    expect(user?.streak_days).toBe(4);
    expect(user?.last_active_date).toBe(testDate);
  });

  it("resets streak to 1 when user had a gap (submitted today but not yesterday)", () => {
    const userId = `U-${crypto.randomUUID()}`;
    seedUser(userId, "2024-01-10", 5);
    seedSong(userId, testDate);
    updateStreaks(testDate);
    const user = getUser(userId);
    expect(user?.streak_days).toBe(1);
    expect(user?.last_active_date).toBe(testDate);
  });

  it("sets streak to 1 for first-ever submission (no previous last_active_date)", () => {
    const userId = `U-${crypto.randomUUID()}`;
    seedUser(userId, null, 0);
    seedSong(userId, testDate);
    updateStreaks(testDate);
    const user = getUser(userId);
    expect(user?.streak_days).toBe(1);
    expect(user?.last_active_date).toBe(testDate);
  });

  it("resets streak to 0 for users who did NOT submit today", () => {
    const userId = `U-${crypto.randomUUID()}`;
    seedUser(userId, "2024-01-14", 3);
    updateStreaks(testDate);
    const user = getUser(userId);
    expect(user?.streak_days).toBe(0);
    expect(user?.last_active_date).toBe("2024-01-14");
  });

  it("does NOT reset streak for users who already submitted today (last_active_date === today)", () => {
    const userId = `U-${crypto.randomUUID()}`;
    seedUser(userId, testDate, 5);
    updateStreaks(testDate);
    const user = getUser(userId);
    expect(user?.streak_days).toBe(5);
  });
});
