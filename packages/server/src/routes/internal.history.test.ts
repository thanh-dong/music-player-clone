import { afterEach, beforeEach, describe, expect, it } from "bun:test";

const { default: app } = await import("../index.js");
const { default: db } = await import("../lib/db.js");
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

function post(path: string, body: unknown) {
  const sessionId = createTestSession();
  const payload =
    typeof body === "object" && body !== null ? { ...body, session_id: sessionId } : body;
  return app.fetch(
    new Request(`http://localhost/internal${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-internal-secret": SECRET },
      body: JSON.stringify(payload),
    }),
  );
}

function seedHistory(date: string, songs: unknown[]): void {
  db.prepare("INSERT OR REPLACE INTO history (date, snapshot) VALUES (?1, ?2)").run(
    date,
    JSON.stringify(songs),
  );
}

describe("POST /internal/history/dates", () => {
  const testDate1 = "2024-01-15";
  const testDate2 = "2024-01-14";

  beforeEach(() => {
    seedHistory(testDate1, [
      {
        id: 1,
        youtube_id: "abc",
        title: "Song A",
        thumbnail_url: null,
        added_by_name: "Alice",
        vote_count: 5,
        created_at: "2024-01-15T10:00:00",
        duration_seconds: 180,
      },
      {
        id: 2,
        youtube_id: "def",
        title: "Song B",
        thumbnail_url: null,
        added_by_name: "Bob",
        vote_count: 3,
        created_at: "2024-01-15T11:00:00",
        duration_seconds: null,
      },
    ]);
    seedHistory(testDate2, [
      {
        id: 3,
        youtube_id: "ghi",
        title: "Song C",
        thumbnail_url: null,
        added_by_name: "Carol",
        vote_count: 8,
        created_at: "2024-01-14T10:00:00",
        duration_seconds: 240,
      },
    ]);
  });

  afterEach(() => {
    db.prepare("DELETE FROM history WHERE date IN (?1, ?2)").run(testDate1, testDate2);
  });

  it("returns dates sorted most recent first", async () => {
    const res = await post("/history/dates", {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: Array<{ date: string; song_count: number; top_song_title: string | null }>;
    };
    expect(body.success).toBe(true);
    const dates = body.data.map((d) => d.date);
    expect(dates).toContain(testDate1);
    expect(dates).toContain(testDate2);
    expect(dates.indexOf(testDate1)).toBeLessThan(dates.indexOf(testDate2));
  });

  it("returns correct song_count and top_song_title", async () => {
    const res = await post("/history/dates", {});
    const body = (await res.json()) as {
      success: boolean;
      data: Array<{ date: string; song_count: number; top_song_title: string | null }>;
    };
    const entry1 = body.data.find((d) => d.date === testDate1);
    expect(entry1?.song_count).toBe(2);
    expect(entry1?.top_song_title).toBe("Song A");
    const entry2 = body.data.find((d) => d.date === testDate2);
    expect(entry2?.song_count).toBe(1);
    expect(entry2?.top_song_title).toBe("Song C");
  });

  it("returns 200 with empty array when no history", async () => {
    db.prepare("DELETE FROM history").run();
    const res = await post("/history/dates", {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: unknown[] };
    expect(body.success).toBe(true);
    expect(body.data).toEqual([]);
  });
});

describe("POST /internal/history/date", () => {
  const testDate = "2024-02-10";

  beforeEach(() => {
    seedHistory(testDate, [
      {
        id: 10,
        youtube_id: "zzz",
        title: "Top Song",
        thumbnail_url: "https://img.example.com/1.jpg",
        added_by_name: "Dave",
        vote_count: 12,
        created_at: "2024-02-10T09:00:00",
        duration_seconds: 210,
      },
      {
        id: 11,
        youtube_id: "yyy",
        title: "Second Song",
        thumbnail_url: null,
        added_by_name: "Eve",
        vote_count: 7,
        created_at: "2024-02-10T10:00:00",
        duration_seconds: null,
      },
    ]);
  });

  afterEach(() => {
    db.prepare("DELETE FROM history WHERE date = ?1").run(testDate);
  });

  it("returns snapshot for a valid date", async () => {
    const res = await post("/history/date", { date: testDate });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: {
        date: string;
        songs: Array<{ rank: number; youtube_id: string; title: string; vote_count: number }>;
      };
    };
    expect(body.success).toBe(true);
    expect(body.data.date).toBe(testDate);
    expect(body.data.songs).toHaveLength(2);
    expect(body.data.songs[0].rank).toBe(1);
    expect(body.data.songs[0].title).toBe("Top Song");
    expect(body.data.songs[0].vote_count).toBe(12);
    expect(body.data.songs[1].rank).toBe(2);
  });

  it("returns 404 when date not found", async () => {
    const res = await post("/history/date", { date: "1999-01-01" });
    expect(res.status).toBe(404);
    const body = (await res.json()) as { success: boolean; error: string };
    expect(body.success).toBe(false);
  });

  it("returns 400 when date is missing", async () => {
    const res = await post("/history/date", {});
    expect(res.status).toBe(400);
  });

  it("returns 400 when date format is invalid", async () => {
    const res = await post("/history/date", { date: "not-a-date" });
    expect(res.status).toBe(400);
  });
});
