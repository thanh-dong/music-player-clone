import { beforeEach, describe, expect, it, mock } from "bun:test";

// Mock dependencies before importing the module under test
mock.module("../lib/broadcast.js", () => ({
  broadcastQueueUpdated: mock(() => {}),
  getRankedSongs: mock(() => []),
}));
mock.module("../lib/now-playing.js", () => ({
  checkNowPlaying: mock(async () => {}),
}));
mock.module("../lib/points.js", () => ({
  awardPoints: mock(() => {}),
}));

const { default: db } = await import("../lib/db.js");
const { handleAudioFinished } = await import("../lib/audio-advance.js");
const { awardPoints } = await import("../lib/points.js");

function seedUser(slackId: string): void {
  db.prepare(`INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)`).run(
    slackId,
    "Test User",
  );
}

async function seedSong(addedBy: string, voteCount = 0): Promise<number> {
  const { todayHCM } = await import("../lib/time.js");
  const youtubeId = `yt-${crypto.randomUUID().slice(0, 8)}`;
  const result = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date, status)
       VALUES (?1, ?2, ?3, ?4, ?5, 'active') RETURNING id`,
    )
    .get(
      `https://youtube.com/watch?v=${youtubeId}`,
      youtubeId,
      `Song ${youtubeId}`,
      addedBy,
      todayHCM(),
    ) as { id: number };

  for (let i = 0; i < voteCount; i++) {
    const voterId = `voter-${crypto.randomUUID()}`;
    db.prepare(`INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)`).run(
      voterId,
      "Voter",
    );
    db.prepare(`INSERT OR IGNORE INTO votes (song_id, user_id) VALUES (?1, ?2)`).run(
      result.id,
      voterId,
    );
  }

  return result.id;
}

function getVoteCount(songId: number): number {
  const row = db.prepare(`SELECT COUNT(*) AS count FROM votes WHERE song_id = ?1`).get(songId) as {
    count: number;
  };
  return row.count;
}

function getSongStatus(songId: number): string {
  const row = db.prepare(`SELECT status FROM songs WHERE id = ?1`).get(songId) as {
    status: string;
  } | null;
  return row?.status ?? "";
}

describe("handleAudioFinished — continuous loop", () => {
  let userId: string;

  beforeEach(async () => {
    userId = `AF-${crypto.randomUUID()}`;
    seedUser(userId);
    const { todayHCM } = await import("../lib/time.js");
    db.prepare(
      `DELETE FROM point_events WHERE ref_id IN (SELECT CAST(id AS TEXT) FROM songs WHERE date = ?1)`,
    ).run(todayHCM());
    db.prepare(`DELETE FROM flags WHERE song_id IN (SELECT id FROM songs WHERE date = ?1)`).run(
      todayHCM(),
    );
    db.prepare(`DELETE FROM skips WHERE song_id IN (SELECT id FROM songs WHERE date = ?1)`).run(
      todayHCM(),
    );
    db.prepare(`DELETE FROM votes WHERE song_id IN (SELECT id FROM songs WHERE date = ?1)`).run(
      todayHCM(),
    );
    db.prepare(`DELETE FROM songs WHERE date = ?1`).run(todayHCM());
    (awardPoints as ReturnType<typeof mock>).mockClear();
  });

  it("keeps the finished song as 'active' (does not set 'played')", async () => {
    const songId = await seedSong(userId, 2);

    await handleAudioFinished();

    expect(getSongStatus(songId)).toBe("active");
  });

  it("deletes all votes for the finished song (resets vote_count to 0)", async () => {
    const songId = await seedSong(userId, 3);
    expect(getVoteCount(songId)).toBe(3);

    await handleAudioFinished();

    expect(getVoteCount(songId)).toBe(0);
  });

  it("awards +10 points on first play", async () => {
    await seedSong(userId, 1);

    await handleAudioFinished();

    expect(awardPoints).toHaveBeenCalledWith(
      userId,
      expect.any(Number),
      "song_played",
      expect.any(String),
    );
  });

  it("does NOT award points if song_played event already exists for this song", async () => {
    const songId = await seedSong(userId, 1);
    // Simulate prior play by inserting a point_event
    db.prepare(
      `INSERT INTO point_events (user_id, delta, reason, ref_id) VALUES (?1, 10, 'song_played', ?2)`,
    ).run(userId, String(songId));

    await handleAudioFinished();

    expect(awardPoints).not.toHaveBeenCalled();
  });

  it("does nothing if no active songs exist", async () => {
    // No songs seeded
    await expect(handleAudioFinished()).resolves.toBeUndefined();
    expect(awardPoints).not.toHaveBeenCalled();
  });

  it("sets played = 1 on the finished song", async () => {
    const songId = await seedSong(userId, 2);

    const beforePlayed = (
      db.prepare("SELECT played FROM songs WHERE id = ?1").get(songId) as { played: number }
    ).played;
    expect(beforePlayed).toBe(0);

    await handleAudioFinished();

    const afterPlayed = (
      db.prepare("SELECT played FROM songs WHERE id = ?1").get(songId) as { played: number }
    ).played;
    expect(afterPlayed).toBe(1);
  });

  it("uses now_playing_id from app_state when set", async () => {
    // Seed two songs — second one has more votes so it would be rank #1 fallback
    const songAId = await seedSong(userId, 0);
    const userId2 = `AF-NP-${crypto.randomUUID()}`;
    seedUser(userId2);
    const songBId = await seedSong(userId2, 3);

    // Manually set now_playing_id to song A
    db.prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES ('now_playing_id', ?1)").run(
      String(songAId),
    );

    await handleAudioFinished();

    // Song A should have been sunk (votes cleared, played = 1)
    const songAPlayed = (
      db.prepare("SELECT played FROM songs WHERE id = ?1").get(songAId) as { played: number }
    ).played;
    expect(songAPlayed).toBe(1);

    // Song B should be untouched
    const songBVotes = (
      db.prepare("SELECT COUNT(*) as count FROM votes WHERE song_id = ?1").get(songBId) as {
        count: number;
      }
    ).count;
    expect(songBVotes).toBe(3);
  });

  it("clears now_playing_id from app_state after finishing", async () => {
    await seedSong(userId, 1);
    db.prepare(
      "INSERT OR REPLACE INTO app_state (key, value) VALUES ('now_playing_id', '999')",
    ).run();

    await handleAudioFinished();

    const row = db.prepare("SELECT value FROM app_state WHERE key = 'now_playing_id'").get() as {
      value: string;
    } | null;
    expect(row?.value).toBe("");
  });

  it("broadcasts queue update after sinking", async () => {
    const { broadcastQueueUpdated } = await import("./broadcast.js");
    (broadcastQueueUpdated as ReturnType<typeof mock>).mockClear();

    await seedSong(userId, 1);

    await handleAudioFinished();

    expect(broadcastQueueUpdated).toHaveBeenCalled();
  });

  it("updates created_at so the just-played song sorts after other 0-vote songs", async () => {
    // Seed song A first (will be rank #1 and played), then song B
    const songAId = await seedSong(userId, 1);
    // Small delay to ensure distinct timestamps
    await new Promise((resolve) => setTimeout(resolve, 10));
    const userId2 = `AF2-${crypto.randomUUID()}`;
    seedUser(userId2);
    const songBId = await seedSong(userId2, 0);

    const createdAtBefore = (
      db.prepare("SELECT created_at FROM songs WHERE id = ?1").get(songAId) as {
        created_at: string;
      }
    ).created_at;

    await handleAudioFinished();

    const createdAtAfter = (
      db.prepare("SELECT created_at FROM songs WHERE id = ?1").get(songAId) as {
        created_at: string;
      }
    ).created_at;
    const createdAtB = (
      db.prepare("SELECT created_at FROM songs WHERE id = ?1").get(songBId) as {
        created_at: string;
      }
    ).created_at;

    // Song A's created_at should be updated (later than before)
    expect(createdAtAfter > createdAtBefore).toBe(true);
    // Song A's new created_at should be after song B's, making B rank #1
    expect(createdAtAfter >= createdAtB).toBe(true);
  });
});
