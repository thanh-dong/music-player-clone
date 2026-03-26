import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { addSongCore } from "./add-song.js";
import db from "./db.js";
import { setAppState } from "./slack-notify.js";
import { todayHCM } from "./time.js";
import type { VideoMetadata } from "./youtube.js";

const SLACK_ID = "U_DURATION_TEST";
const ADMIN_SLACK_ID_TEST = "U_DURATION_ADMIN";
const TODAY = todayHCM();

function seedUser(slackId: string, isAdmin = false) {
  db.prepare(
    "INSERT OR IGNORE INTO users (slack_id, display_name, avatar_url, is_admin) VALUES (?1, ?2, ?3, ?4)",
  ).run(slackId, "Test User", null, isAdmin ? 1 : 0);
}

function cleanUp(slackId: string) {
  db.prepare("DELETE FROM point_events WHERE user_id = ?1").run(slackId);
  db.prepare("DELETE FROM achievements WHERE user_id = ?1").run(slackId);
  db.prepare("DELETE FROM votes WHERE user_id = ?1").run(slackId);
  db.prepare("DELETE FROM songs WHERE added_by = ?1").run(slackId);
  db.prepare("DELETE FROM users WHERE slack_id = ?1").run(slackId);
}

// Mock fetchVideoMetadata to return controlled duration values
const mockFetchVideoMetadata = mock(
  async (_id: string): Promise<VideoMetadata | null> => ({
    title: "Test Song",
    thumbnail_url: "https://img.youtube.com/vi/abc123/hqdefault.jpg",
    embeddable: true,
    category: null,
    tags: [],
    duration_seconds: 240, // 4 minutes by default
  }),
);

mock.module("./youtube.js", () => ({
  fetchVideoMetadata: mockFetchVideoMetadata,
}));

describe("addSongCore — max duration enforcement", () => {
  beforeEach(() => {
    seedUser(SLACK_ID);
    seedUser(ADMIN_SLACK_ID_TEST, true);
    // Reset to unlimited
    setAppState("max_song_duration", "0");
  });

  afterEach(() => {
    cleanUp(SLACK_ID);
    cleanUp(ADMIN_SLACK_ID_TEST);
    db.prepare("DELETE FROM songs WHERE date = ?1").run(TODAY);
  });

  it("allows song when limit is 0 (unlimited)", async () => {
    setAppState("max_song_duration", "0");
    mockFetchVideoMetadata.mockResolvedValueOnce({
      title: "Long Song",
      thumbnail_url: "https://img.youtube.com/vi/abc123/hqdefault.jpg",
      embeddable: true,
      category: null,
      tags: [],
      duration_seconds: 3600, // 60 min
    });
    const result = await addSongCore(SLACK_ID, {
      youtube_url: "https://www.youtube.com/watch?v=abc123abc12",
    });
    expect(result.success).toBe(true);
  });

  it("allows song when duration is under the limit", async () => {
    setAppState("max_song_duration", "600"); // 10 min limit
    mockFetchVideoMetadata.mockResolvedValueOnce({
      title: "Short Song",
      thumbnail_url: "https://img.youtube.com/vi/abc123/hqdefault.jpg",
      embeddable: true,
      category: null,
      tags: [],
      duration_seconds: 180, // 3 min
    });
    const result = await addSongCore(SLACK_ID, {
      youtube_url: "https://www.youtube.com/watch?v=abc123abc12",
    });
    expect(result.success).toBe(true);
  });

  it("rejects song when duration exceeds the limit", async () => {
    setAppState("max_song_duration", "300"); // 5 min limit
    mockFetchVideoMetadata.mockResolvedValueOnce({
      title: "Too Long Song",
      thumbnail_url: "https://img.youtube.com/vi/abc123/hqdefault.jpg",
      embeddable: true,
      category: null,
      tags: [],
      duration_seconds: 600, // 10 min
    });
    const result = await addSongCore(SLACK_ID, {
      youtube_url: "https://www.youtube.com/watch?v=abc123abc12",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.status).toBe(400);
      expect(result.error).toContain("too long");
    }
  });

  it("allows song when duration_seconds is null (unknown duration)", async () => {
    setAppState("max_song_duration", "300"); // 5 min limit
    mockFetchVideoMetadata.mockResolvedValueOnce({
      title: "Unknown Duration",
      thumbnail_url: "https://img.youtube.com/vi/abc123/hqdefault.jpg",
      embeddable: true,
      category: null,
      tags: [],
      duration_seconds: null,
    });
    const result = await addSongCore(SLACK_ID, {
      youtube_url: "https://www.youtube.com/watch?v=abc123abc12",
    });
    expect(result.success).toBe(true);
  });

  it("allows admin to add song that exceeds the limit", async () => {
    setAppState("max_song_duration", "300"); // 5 min limit
    mockFetchVideoMetadata.mockResolvedValueOnce({
      title: "Admin Long Song",
      thumbnail_url: "https://img.youtube.com/vi/abc123/hqdefault.jpg",
      embeddable: true,
      category: null,
      tags: [],
      duration_seconds: 600, // 10 min
    });
    const result = await addSongCore(ADMIN_SLACK_ID_TEST, {
      youtube_url: "https://www.youtube.com/watch?v=abc123abc12",
    });
    expect(result.success).toBe(true);
  });
});
