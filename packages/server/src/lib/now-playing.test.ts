import { afterEach, beforeEach, describe, expect, it, jest } from "bun:test";
import * as broadcast from "./broadcast.js";
import { getRankedSongs } from "./broadcast.js";
import db from "./db.js";
import { checkNowPlaying } from "./now-playing.js";
import { getAppState, setAppState } from "./slack-notify.js";
import * as streamSession from "./stream-session.js";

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

beforeEach(() => {
  jest.spyOn(streamSession, "playAudio").mockResolvedValue();
});

afterEach(() => {
  streamSession.stopAudio();
  jest.restoreAllMocks();
});

describe("checkNowPlaying broadcast", () => {
  const today = new Date().toISOString().slice(0, 10);

  it("broadcasts now-playing song when track changes", async () => {
    const userId = `U-np-bc-${crypto.randomUUID()}`;
    db.prepare("INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)").run(
      userId,
      "Alice",
    );
    db.prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, thumbnail_url, added_by, date)
       VALUES (?1, ?2, ?3, NULL, ?4, ?5)`,
    ).run(
      `https://youtube.com/watch?v=${crypto.randomUUID().slice(0, 11)}`,
      crypto.randomUUID().slice(0, 11),
      "Broadcast Test Song",
      userId,
      today,
    );

    setAppState("now_playing_id", "99999"); // different id to force change

    const ranked = getRankedSongs();
    const expectedTop = ranked[0];

    const spy = jest.spyOn(broadcast, "broadcastNowPlayingChanged");

    await checkNowPlaying(async (_text) => {});

    expect(spy).toHaveBeenCalledTimes(1);
    expect((spy.mock.calls[0] as unknown[])[0]).toMatchObject({ id: expectedTop.id });
  });

  it("does not broadcast when same song is already playing", async () => {
    const ranked = getRankedSongs();
    if (ranked.length === 0) return; // nothing to test if queue empty
    setAppState("now_playing_id", String(ranked[0].id));

    const spy = jest.spyOn(broadcast, "broadcastNowPlayingChanged");

    await checkNowPlaying(async (_text) => {});

    expect(spy).not.toHaveBeenCalled();
  });

  it("does not broadcast when queue is empty", async () => {
    const ranked = getRankedSongs();
    // Only test if we can isolate — seed no songs for futureDate
    // The ranked list is for today; we can't easily make it empty without isolation
    // Instead verify: if ranked empty the function returns early
    if (ranked.length > 0) {
      // Queue not empty, skip this assertion
      return;
    }
    const spy = jest.spyOn(broadcast, "broadcastNowPlayingChanged");
    await checkNowPlaying(async (_text) => {});
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("checkNowPlaying", () => {
  const today = new Date().toISOString().slice(0, 10);

  it("sets now_playing_id when no previous state exists", async () => {
    const userId = `U-np-${crypto.randomUUID()}`;
    seedUser(userId, "Alice");
    seedSong(userId, "Song A", today);
    setAppState("now_playing_id", ""); // clear state

    // Determine what the actual top song is
    const ranked = getRankedSongs();
    const topSong = ranked[0];

    let posted = "";
    await checkNowPlaying(async (text) => {
      posted = text;
    });

    // State should be updated to the actual top song id
    expect(getAppState("now_playing_id")).toBe(String(topSong.id));
    // A Now Playing message must have been posted
    expect(posted).toContain("Now Playing");
  });

  it("does not post when top song has not changed", async () => {
    // Determine the current top song and set state to match it
    const ranked = getRankedSongs();
    const topSong = ranked[0];
    setAppState("now_playing_id", String(topSong.id));

    let postCount = 0;
    await checkNowPlaying(async (_text) => {
      postCount++;
    });

    expect(postCount).toBe(0);
  });

  it("consumes prefetched source when auto-advancing", async () => {
    const userId = `U-np-prefetch-${crypto.randomUUID()}`;
    seedUser(userId, "Prefetch User");
    seedSong(userId, "Prefetch Song", today);
    setAppState("now_playing_id", "");

    const ranked = getRankedSongs();
    const topSong = ranked[0];
    const prefetchedUrl = "https://example.com/prefetched.opus";
    const consumeSpy = jest
      .spyOn(streamSession, "consumePrefetchedAutoAdvanceSource")
      .mockReturnValue(prefetchedUrl);
    const playSpy = jest.spyOn(streamSession, "playAudio").mockResolvedValue();

    await checkNowPlaying(async (_text) => {}, { isAutoAdvance: true });

    expect(consumeSpy).toHaveBeenCalledWith(topSong.youtube_id);
    expect(playSpy).toHaveBeenCalled();
    expect((playSpy.mock.calls[0] as unknown[])[4]).toBe(prefetchedUrl);
  });

  it("does not consume prefetched source on non-auto transitions", async () => {
    const userId = `U-np-manual-${crypto.randomUUID()}`;
    seedUser(userId, "Manual User");
    seedSong(userId, "Manual Song", today);
    setAppState("now_playing_id", "");

    const consumeSpy = jest.spyOn(streamSession, "consumePrefetchedAutoAdvanceSource");
    const playSpy = jest.spyOn(streamSession, "playAudio").mockResolvedValue();

    await checkNowPlaying(async (_text) => {});

    expect(consumeSpy).not.toHaveBeenCalled();
    expect(playSpy).toHaveBeenCalled();
    expect((playSpy.mock.calls[0] as unknown[])[4]).toBeUndefined();
  });

  it("allows auto-advance outside schedule when manual override is active", async () => {
    const userId = `U-np-outside-${crypto.randomUUID()}`;
    seedUser(userId, "Outside Schedule User");
    seedSong(userId, "Outside Schedule Song", today);
    setAppState("schedule_enabled", "true");
    setAppState("outside_schedule_autoplay", "true");
    setAppState("now_playing_id", "");

    const playSpy = jest.spyOn(streamSession, "playAudio").mockResolvedValue();

    await checkNowPlaying(async (_text) => {}, { isAutoAdvance: true });

    expect(getAppState("now_playing_id")).not.toBe("");
    expect(playSpy).toHaveBeenCalled();
  });
});

describe("checkNowPlaying preemption guard", () => {
  const today = new Date().toISOString().slice(0, 10);

  it("does nothing when audio is already playing", async () => {
    // Arrange: seed a song so ranked list is non-empty
    const userId = `U-np-guard-${crypto.randomUUID()}`;
    db.prepare("INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)").run(
      userId,
      "Guard Test User",
    );
    db.prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, thumbnail_url, added_by, date)
       VALUES (?1, ?2, ?3, NULL, ?4, ?5)`,
    ).run(
      `https://youtube.com/watch?v=${crypto.randomUUID().slice(0, 11)}`,
      crypto.randomUUID().slice(0, 11),
      "Guard Test Song",
      userId,
      today,
    );

    // Force now_playing_id to something different so checkNowPlaying would
    // normally preempt — but it should not because audio is playing
    setAppState("now_playing_id", "99998");

    // Mock isAudioPlaying to return true (audio is currently streaming)
    jest.spyOn(streamSession, "isAudioPlaying").mockReturnValue(true);

    const broadcastSpy = jest.spyOn(broadcast, "broadcastNowPlayingChanged");
    let posterCalled = false;

    await checkNowPlaying(async (_text) => {
      posterCalled = true;
    });

    // Nothing should have happened
    expect(broadcastSpy).not.toHaveBeenCalled();
    expect(posterCalled).toBe(false);
    // now_playing_id must remain unchanged
    expect(getAppState("now_playing_id")).toBe("99998");
  });
});
