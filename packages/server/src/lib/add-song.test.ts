import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { addSongCore } from "./add-song.js";
import db from "./db.js";
import { todayHCM } from "./time.js";

// Minimal test user required by FK / query logic
const TEST_SLACK_ID = "U_TEST_AUTO_VOTE";
const TEST_YOUTUBE_URL = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

function seedUser() {
  db.prepare(
    "INSERT OR IGNORE INTO users (slack_id, display_name, avatar_url) VALUES (?1, ?2, ?3)",
  ).run(TEST_SLACK_ID, "Test User", "https://example.com/avatar.png");
}

function cleanUp() {
  db.prepare("DELETE FROM point_events WHERE user_id = ?1").run(TEST_SLACK_ID);
  db.prepare("DELETE FROM achievements WHERE user_id = ?1").run(TEST_SLACK_ID);
  db.prepare("DELETE FROM skips WHERE user_id = ?1").run(TEST_SLACK_ID);
  db.prepare("DELETE FROM flags WHERE user_id = ?1").run(TEST_SLACK_ID);
  db.prepare("DELETE FROM votes WHERE user_id = ?1").run(TEST_SLACK_ID);
  db.prepare("DELETE FROM songs WHERE added_by = ?1").run(TEST_SLACK_ID);
  db.prepare("DELETE FROM sessions WHERE user_id = ?1").run(TEST_SLACK_ID);
  db.prepare("DELETE FROM users WHERE slack_id = ?1").run(TEST_SLACK_ID);
}

// --- Helpers for vote-reset tests ---

function seedUser2(slackId: string) {
  db.prepare(
    "INSERT OR IGNORE INTO users (slack_id, display_name, avatar_url) VALUES (?1, ?2, ?3)",
  ).run(slackId, "Test User", null);
}

function seedSong2(overrides: {
  youtube_id: string;
  date: string;
  added_by: string;
  status?: string;
  played?: number;
}): number {
  const row = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, thumbnail_url, added_by, date, status, played)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
       RETURNING id`,
    )
    .get(
      `https://youtube.com/watch?v=${overrides.youtube_id}`,
      overrides.youtube_id,
      "Old Title",
      null,
      overrides.added_by,
      overrides.date,
      overrides.status ?? "removed",
      overrides.played ?? 1,
    ) as { id: number };
  return row.id;
}

function seedVote2(songId: number, userId: string) {
  db.prepare("INSERT OR IGNORE INTO votes (song_id, user_id) VALUES (?1, ?2)").run(songId, userId);
}

function getVoteCount(songId: number): number {
  const row = db.prepare("SELECT COUNT(*) as count FROM votes WHERE song_id = ?1").get(songId) as {
    count: number;
  };
  return row.count;
}

const REACTIVATION_YT_ID = "dQw4w9WgXcQ";

describe("addSongCore — vote reset on reactivation", () => {
  const TODAY = todayHCM();
  const SUBMITTER = "U_SUBMITTER_VR";
  const VOTER_1 = "U_VOTER1_VR";
  const VOTER_2 = "U_VOTER2_VR";

  beforeEach(() => {
    seedUser2(SUBMITTER);
    seedUser2(VOTER_1);
    seedUser2(VOTER_2);
  });

  afterEach(() => {
    db.prepare(
      "DELETE FROM votes WHERE song_id IN (SELECT id FROM songs WHERE youtube_id = ?1)",
    ).run(REACTIVATION_YT_ID);
    db.prepare("DELETE FROM point_events WHERE user_id IN (?1, ?2, ?3)").run(
      SUBMITTER,
      VOTER_1,
      VOTER_2,
    );
    db.prepare("DELETE FROM achievements WHERE user_id IN (?1, ?2, ?3)").run(
      SUBMITTER,
      VOTER_1,
      VOTER_2,
    );
    db.prepare("DELETE FROM songs WHERE youtube_id = ?1").run(REACTIVATION_YT_ID);
    db.prepare("DELETE FROM users WHERE slack_id IN (?1, ?2, ?3)").run(SUBMITTER, VOTER_1, VOTER_2);
  });

  it("resets vote count to 1 when reactivating a song that had stale votes", async () => {
    const songId = seedSong2({
      youtube_id: REACTIVATION_YT_ID,
      date: TODAY,
      added_by: VOTER_1,
      status: "removed",
      played: 1,
    });
    seedVote2(songId, VOTER_1);
    seedVote2(songId, VOTER_2);
    seedVote2(songId, SUBMITTER);
    expect(getVoteCount(songId)).toBe(3);

    const result = await addSongCore(SUBMITTER, {
      youtube_url: `https://youtube.com/watch?v=${REACTIVATION_YT_ID}`,
    });

    if (!result.success) return; // YouTube unreachable in CI
    expect(getVoteCount(result.song.id)).toBe(1);
  });

  it("vote belongs to the current submitter after reactivation", async () => {
    const songId = seedSong2({
      youtube_id: REACTIVATION_YT_ID,
      date: TODAY,
      added_by: VOTER_1,
      status: "removed",
      played: 1,
    });
    seedVote2(songId, VOTER_1);
    seedVote2(songId, VOTER_2);

    const result = await addSongCore(SUBMITTER, {
      youtube_url: `https://youtube.com/watch?v=${REACTIVATION_YT_ID}`,
    });

    if (!result.success) return; // YouTube unreachable in CI

    const votes = db
      .prepare("SELECT user_id FROM votes WHERE song_id = ?1")
      .all(result.song.id) as { user_id: string }[];
    expect(votes).toHaveLength(1);
    expect(votes[0].user_id).toBe(SUBMITTER);
  });

  it("fresh song add (no prior record) still starts at 1 vote", async () => {
    const FRESH_ID = "AAAAAAAAAAA";
    db.prepare("DELETE FROM songs WHERE youtube_id = ?1").run(FRESH_ID);

    const result = await addSongCore(SUBMITTER, {
      youtube_url: `https://youtube.com/watch?v=${FRESH_ID}`,
    });

    if (!result.success) return; // YouTube unreachable in CI
    expect(getVoteCount(result.song.id)).toBe(1);

    db.prepare("DELETE FROM votes WHERE song_id = ?1").run(result.song.id);
    db.prepare("DELETE FROM point_events WHERE user_id = ?1").run(SUBMITTER);
    db.prepare("DELETE FROM achievements WHERE user_id = ?1").run(SUBMITTER);
    db.prepare("DELETE FROM songs WHERE id = ?1").run(result.song.id);
  });
});

describe("addSongCore — auto-vote", () => {
  beforeEach(seedUser);
  afterEach(cleanUp);

  it("inserts a vote row for the submitter after adding a song", async () => {
    const result = await addSongCore(TEST_SLACK_ID, { youtube_url: TEST_YOUTUBE_URL });

    // If YouTube is unreachable in CI, skip rather than fail
    if (!result.success) return;

    const voteRow = db
      .prepare("SELECT * FROM votes WHERE song_id = ?1 AND user_id = ?2")
      .get(result.song.id, TEST_SLACK_ID) as { song_id: number; user_id: string } | null;

    expect(voteRow).not.toBeNull();
    expect(voteRow?.user_id).toBe(TEST_SLACK_ID);
  });

  it("vote_count is 1 for a newly added song", async () => {
    const result = await addSongCore(TEST_SLACK_ID, { youtube_url: TEST_YOUTUBE_URL });

    if (!result.success) return;

    const row = db
      .prepare(
        `SELECT COUNT(DISTINCT v.user_id) as vote_count
         FROM songs s
         LEFT JOIN votes v ON v.song_id = s.id
         WHERE s.id = ?1`,
      )
      .get(result.song.id) as { vote_count: number };

    expect(row.vote_count).toBe(1);
  });
});
