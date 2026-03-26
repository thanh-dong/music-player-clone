import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";

const mockCheckNowPlaying = mock(async () => {});
const mockIsKaraokeModeActive = mock(() => false);
const mockFetchVideoMetadata = mock(async () => ({
  title: "Test Song",
  thumbnail_url: "https://img.youtube.com/vi/abc123/hqdefault.jpg",
  embeddable: true,
  category: null,
  tags: [],
  duration_seconds: 240,
}));

mock.module("./now-playing.js", () => ({
  checkNowPlaying: mockCheckNowPlaying,
}));

mock.module("./karaoke-state.js", () => ({
  isKaraokeModeActive: mockIsKaraokeModeActive,
}));

mock.module("./youtube.js", () => ({
  fetchVideoMetadata: mockFetchVideoMetadata,
}));

mock.module("./llm-intro.js", () => ({
  generateAndStoreIntroduction: mock(async () => {}),
}));

import { addSongCore } from "./add-song.js";
import db from "./db.js";

const TEST_SLACK_ID = "U_KARAOKE_ADD_TEST";
const TEST_YOUTUBE_URL = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

function seedUser() {
  db.prepare(
    "INSERT OR IGNORE INTO users (slack_id, display_name, avatar_url) VALUES (?1, ?2, ?3)",
  ).run(TEST_SLACK_ID, "Test User", null);
}

function cleanUp() {
  db.prepare("DELETE FROM point_events WHERE user_id = ?1").run(TEST_SLACK_ID);
  db.prepare("DELETE FROM achievements WHERE user_id = ?1").run(TEST_SLACK_ID);
  db.prepare("DELETE FROM votes WHERE user_id = ?1").run(TEST_SLACK_ID);
  db.prepare("DELETE FROM songs WHERE added_by = ?1").run(TEST_SLACK_ID);
  db.prepare("DELETE FROM users WHERE slack_id = ?1").run(TEST_SLACK_ID);
  mockCheckNowPlaying.mockClear();
  mockIsKaraokeModeActive.mockReset();
  mockIsKaraokeModeActive.mockReturnValue(false);
  mockFetchVideoMetadata.mockClear();
}

describe("addSongCore karaoke guard", () => {
  beforeEach(seedUser);
  afterEach(cleanUp);

  it("does not auto-select now playing when karaoke mode is active", async () => {
    mockIsKaraokeModeActive.mockReturnValue(true);

    const result = await addSongCore(TEST_SLACK_ID, { youtube_url: TEST_YOUTUBE_URL });

    expect(result.success).toBe(true);
    expect(mockCheckNowPlaying).not.toHaveBeenCalled();
  });

  it("does not call checkNowPlaying from addSongCore in audio mode (handled externally)", async () => {
    const result = await addSongCore(TEST_SLACK_ID, { youtube_url: TEST_YOUTUBE_URL });

    expect(result.success).toBe(true);
    // addSongCore no longer triggers auto-select; now-playing is managed by the playback layer
    expect(mockCheckNowPlaying).not.toHaveBeenCalled();
  });
});
