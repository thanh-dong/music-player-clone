import { describe, expect, it } from "vitest";
import {
  ACHIEVEMENT_GENRE_MASTER_THRESHOLD,
  ACHIEVEMENT_HOT_STREAK_CONSECUTIVE,
  ACHIEVEMENT_META,
  ACHIEVEMENT_STREAK_KEEPER_THRESHOLD,
  AUDIO_CLIENT_START_BUFFER_MS,
  AUDIO_MAX_BUFFER_MS,
  AUDIO_PREBUFFER_MS,
  AUDIO_SCHEDULED_AHEAD_MS,
  AUDIO_START_SCHEDULE_LEAD_MS,
  AUDIO_STREAM_BITRATE,
  AUDIO_STREAM_CHANNELS,
  AUDIO_STREAM_SAMPLE_RATE,
  DAILY_SONG_LIMIT,
  DEFAULT_GENRE_LIST,
  DEMO_SONG_COUNT,
  DEMO_TARGET_ATTR,
  DEMO_USER_COUNT,
  DEMO_USER_IDS,
  FFMPEG_GRACE_PERIOD_MS,
  FFMPEG_MAX_RETRIES,
  FLAG_THRESHOLD,
  GUIDED_DEMO_FLOWS,
  HISTORY_DATES_LIMIT,
  LEADERBOARD_BROADCAST_DEBOUNCE_MS,
  LEADERBOARD_TOP_N,
  OAUTH_STATE_MAX_AGE_SECONDS,
  POINTS_SONG_PLAYED,
  POINTS_SONG_SUBMITTED,
  POINTS_SONG_SUSPENDED_CLAWBACK,
  POINTS_VOTE_RECEIVED,
  SESSION_COOKIE_MAX_AGE_SECONDS,
  SESSION_DURATION_MS,
  SESSION_RENEWAL_THRESHOLD_MS,
  WEEKLY_SKIP_LIMIT,
  YT_DLP_EXTRACTION_MAX_RETRIES,
  YT_DLP_EXTRACTION_RETRY_DELAY_MS,
  YT_DLP_TIMEOUT_MS,
} from "./constants.js";

describe("session constants", () => {
  it("SESSION_DURATION_MS is 8 hours", () => {
    expect(SESSION_DURATION_MS).toBe(8 * 60 * 60 * 1000);
  });

  it("SESSION_COOKIE_MAX_AGE_SECONDS matches duration", () => {
    expect(SESSION_COOKIE_MAX_AGE_SECONDS).toBe(28800);
    expect(SESSION_COOKIE_MAX_AGE_SECONDS).toBe(SESSION_DURATION_MS / 1000);
  });

  it("SESSION_RENEWAL_THRESHOLD_MS is 1 hour", () => {
    expect(SESSION_RENEWAL_THRESHOLD_MS).toBe(60 * 60 * 1000);
  });

  it("SESSION_RENEWAL_THRESHOLD_MS is less than SESSION_DURATION_MS", () => {
    expect(SESSION_RENEWAL_THRESHOLD_MS).toBeLessThan(SESSION_DURATION_MS);
  });

  it("OAUTH_STATE_MAX_AGE_SECONDS is 5 minutes", () => {
    expect(OAUTH_STATE_MAX_AGE_SECONDS).toBe(300);
  });
});

describe("game mechanics", () => {
  it("DAILY_SONG_LIMIT is a positive integer", () => {
    expect(DAILY_SONG_LIMIT).toBeGreaterThan(0);
    expect(Number.isInteger(DAILY_SONG_LIMIT)).toBe(true);
  });

  it("FLAG_THRESHOLD is a positive integer", () => {
    expect(FLAG_THRESHOLD).toBeGreaterThan(0);
    expect(Number.isInteger(FLAG_THRESHOLD)).toBe(true);
  });

  it("WEEKLY_SKIP_LIMIT is a positive integer", () => {
    expect(WEEKLY_SKIP_LIMIT).toBeGreaterThan(0);
    expect(Number.isInteger(WEEKLY_SKIP_LIMIT)).toBe(true);
  });
});

describe("points constants", () => {
  it("positive awards are positive numbers", () => {
    expect(POINTS_SONG_SUBMITTED).toBeGreaterThan(0);
    expect(POINTS_VOTE_RECEIVED).toBeGreaterThan(0);
    expect(POINTS_SONG_PLAYED).toBeGreaterThan(0);
  });

  it("clawback is negative", () => {
    expect(POINTS_SONG_SUSPENDED_CLAWBACK).toBeLessThan(0);
  });

  it("song played awards more than song submitted", () => {
    expect(POINTS_SONG_PLAYED).toBeGreaterThan(POINTS_SONG_SUBMITTED);
  });

  it("vote received awards less than song submitted", () => {
    expect(POINTS_VOTE_RECEIVED).toBeLessThan(POINTS_SONG_SUBMITTED);
  });
});

describe("achievement constants", () => {
  it("thresholds are positive integers", () => {
    expect(ACHIEVEMENT_GENRE_MASTER_THRESHOLD).toBeGreaterThan(0);
    expect(ACHIEVEMENT_STREAK_KEEPER_THRESHOLD).toBeGreaterThan(0);
    expect(ACHIEVEMENT_HOT_STREAK_CONSECUTIVE).toBeGreaterThan(0);
  });

  it("ACHIEVEMENT_META has all achievement types", () => {
    const expectedTypes = [
      "dj_of_week",
      "crowd_pleaser",
      "early_bird",
      "streak_keeper",
      "genre_master",
      "hot_streak",
      "comeback_kid",
    ];

    for (const type of expectedTypes) {
      expect(ACHIEVEMENT_META).toHaveProperty(type);
    }
  });

  it("every ACHIEVEMENT_META entry has required fields", () => {
    for (const [key, meta] of Object.entries(ACHIEVEMENT_META)) {
      expect(meta.name, `${key}.name`).toBeTruthy();
      expect(typeof meta.name).toBe("string");
      expect(meta.description, `${key}.description`).toBeTruthy();
      expect(typeof meta.description).toBe("string");
      expect(meta.icon, `${key}.icon`).toBeTruthy();
      expect(typeof meta.icon).toBe("string");
      expect(meta.color, `${key}.color`).toBeTruthy();
      expect(typeof meta.color).toBe("string");
      expect(meta.iconBg, `${key}.iconBg`).toBeTruthy();
      expect(typeof meta.iconBg).toBe("string");
    }
  });

  it("ACHIEVEMENT_META colors are valid hex colors", () => {
    const hexColorRegex = /^#[0-9A-Fa-f]{6}$/;
    for (const [key, meta] of Object.entries(ACHIEVEMENT_META)) {
      expect(meta.color, `${key}.color should be hex`).toMatch(hexColorRegex);
      expect(meta.iconBg, `${key}.iconBg should be hex`).toMatch(hexColorRegex);
    }
  });
});

describe("audio streaming constants", () => {
  it("sample rate is 48kHz", () => {
    expect(AUDIO_STREAM_SAMPLE_RATE).toBe(48_000);
  });

  it("channels is 2 (stereo)", () => {
    expect(AUDIO_STREAM_CHANNELS).toBe(2);
  });

  it("bitrate is 160kbps", () => {
    expect(AUDIO_STREAM_BITRATE).toBe(160_000);
  });

  it("max buffer is greater than prebuffer", () => {
    expect(AUDIO_MAX_BUFFER_MS).toBeGreaterThan(AUDIO_PREBUFFER_MS);
  });

  it("client start buffer is small and non-zero", () => {
    expect(AUDIO_CLIENT_START_BUFFER_MS).toBe(120);
  });

  it("schedule lead time is positive", () => {
    expect(AUDIO_START_SCHEDULE_LEAD_MS).toBeGreaterThan(0);
  });

  it("scheduled ahead is positive", () => {
    expect(AUDIO_SCHEDULED_AHEAD_MS).toBeGreaterThan(0);
  });
});

describe("external service constants", () => {
  it("YT_DLP_TIMEOUT_MS is positive", () => {
    expect(YT_DLP_TIMEOUT_MS).toBeGreaterThan(0);
  });

  it("FFMPEG_MAX_RETRIES is a positive integer", () => {
    expect(FFMPEG_MAX_RETRIES).toBeGreaterThan(0);
    expect(Number.isInteger(FFMPEG_MAX_RETRIES)).toBe(true);
  });

  it("YT_DLP_EXTRACTION_MAX_RETRIES is a positive integer", () => {
    expect(YT_DLP_EXTRACTION_MAX_RETRIES).toBeGreaterThan(0);
    expect(Number.isInteger(YT_DLP_EXTRACTION_MAX_RETRIES)).toBe(true);
  });

  it("YT_DLP_EXTRACTION_RETRY_DELAY_MS is positive", () => {
    expect(YT_DLP_EXTRACTION_RETRY_DELAY_MS).toBeGreaterThan(0);
  });

  it("FFMPEG_GRACE_PERIOD_MS is positive", () => {
    expect(FFMPEG_GRACE_PERIOD_MS).toBeGreaterThan(0);
  });
});

describe("DEFAULT_GENRE_LIST", () => {
  it("has 20 genres", () => {
    expect(DEFAULT_GENRE_LIST).toHaveLength(20);
  });

  it("contains only unique values", () => {
    const unique = new Set(DEFAULT_GENRE_LIST);
    expect(unique.size).toBe(DEFAULT_GENRE_LIST.length);
  });

  it("contains only non-empty strings", () => {
    for (const genre of DEFAULT_GENRE_LIST) {
      expect(typeof genre).toBe("string");
      expect(genre.trim().length).toBeGreaterThan(0);
    }
  });
});

describe("leaderboard and history limits", () => {
  it("LEADERBOARD_TOP_N is a positive integer", () => {
    expect(LEADERBOARD_TOP_N).toBeGreaterThan(0);
    expect(Number.isInteger(LEADERBOARD_TOP_N)).toBe(true);
  });

  it("LEADERBOARD_BROADCAST_DEBOUNCE_MS is positive", () => {
    expect(LEADERBOARD_BROADCAST_DEBOUNCE_MS).toBeGreaterThan(0);
  });

  it("HISTORY_DATES_LIMIT is a positive integer", () => {
    expect(HISTORY_DATES_LIMIT).toBeGreaterThan(0);
    expect(Number.isInteger(HISTORY_DATES_LIMIT)).toBe(true);
  });
});

describe("demo constants", () => {
  it("DEMO_USER_IDS has expected user keys", () => {
    expect(DEMO_USER_IDS.DJ_PHOENIX).toBeDefined();
    expect(DEMO_USER_IDS.MELODY_QUEEN).toBeDefined();
    expect(DEMO_USER_IDS.BASS_DROP).toBeDefined();
    expect(DEMO_USER_IDS.CHILL_VIBES).toBeDefined();
    expect(DEMO_USER_IDS.DEMO_ADMIN).toBeDefined();
  });

  it("DEMO_USER_IDS values are unique strings starting with UDEMO", () => {
    const ids = Object.values(DEMO_USER_IDS);
    const unique = new Set(ids);
    expect(unique.size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^UDEMO\d+$/);
    }
  });

  it("DEMO_SONG_COUNT is a positive integer", () => {
    expect(DEMO_SONG_COUNT).toBeGreaterThan(0);
    expect(Number.isInteger(DEMO_SONG_COUNT)).toBe(true);
  });

  it("DEMO_USER_COUNT matches number of user IDs", () => {
    expect(DEMO_USER_COUNT).toBe(Object.keys(DEMO_USER_IDS).length);
  });

  it("GUIDED_DEMO_FLOWS has all expected flows", () => {
    expect(GUIDED_DEMO_FLOWS.SUBMIT_SONG).toBe("submit-song");
    expect(GUIDED_DEMO_FLOWS.VOTE_ON_SONGS).toBe("vote-on-songs");
    expect(GUIDED_DEMO_FLOWS.EXPLORE_LEADERBOARD).toBe("explore-leaderboard");
    expect(GUIDED_DEMO_FLOWS.FLAG_A_SONG).toBe("flag-a-song");
    expect(GUIDED_DEMO_FLOWS.ADMIN_FLAGGED_SONGS).toBe("admin-flagged-songs");
    expect(GUIDED_DEMO_FLOWS.ADMIN_BLACKLIST_GENRES).toBe("admin-blacklist-genres");
  });

  it("GUIDED_DEMO_FLOWS values are unique", () => {
    const values = Object.values(GUIDED_DEMO_FLOWS);
    const unique = new Set(values);
    expect(unique.size).toBe(values.length);
  });

  it("DEMO_TARGET_ATTR is a valid data attribute name", () => {
    expect(DEMO_TARGET_ATTR).toMatch(/^data-[a-z-]+$/);
  });
});
