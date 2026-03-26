import type { AchievementType } from "./types.js";

export const DEFAULT_VOLUME = 0.8;
export const SEEK_STEP_SECONDS = 10;
export const VOLUME_STEP = 0.1;

export const SESSION_DURATION_MS = 8 * 60 * 60 * 1000;
export const SESSION_COOKIE_MAX_AGE_SECONDS = 28800;
export const SESSION_RENEWAL_THRESHOLD_MS = 60 * 60 * 1000;
export const OAUTH_STATE_MAX_AGE_SECONDS = 300;

export const DEV_USER_SLACK_ID = "DEV001";
export const ALIAS_MIN_LENGTH = 2;
export const ALIAS_MAX_LENGTH = 24;
export const PLAYLIST_NAME_MAX_LENGTH = 100;

export const DAILY_SONG_LIMIT = 5;
/** Default max song duration in seconds. 0 = unlimited. */
export const MAX_SONG_DURATION = 0;
export const PREVIEW_DEBOUNCE_MS = 500;
export const RECENT_ADDITIONS_LIMIT = 10;

export const PLAYLIST_POLL_INTERVAL_MS = 30_000;
/** Polling interval for data covered by socket invalidation — used as a fallback. */
export const REALTIME_POLL_INTERVAL_MS = 60_000;
export const FALLBACK_PLAYLIST_LIMIT = 10;
export const HCM_TIMEZONE = "Asia/Ho_Chi_Minh";

export const FLAG_THRESHOLD = 5;

export const POINTS_SONG_SUBMITTED = 5;
export const POINTS_VOTE_RECEIVED = 2;
export const POINTS_SONG_PLAYED = 10;
export const POINTS_SONG_SUSPENDED_CLAWBACK = -5;

export const ACHIEVEMENT_GENRE_MASTER_THRESHOLD = 5;
export const ACHIEVEMENT_STREAK_KEEPER_THRESHOLD = 5;
export const ACHIEVEMENT_HOT_STREAK_CONSECUTIVE = 3;

export const SONG_REMOVED_REASON_FLAGGED = "flagged";
export const SONG_REMOVED_REASON_BLACKLISTED = "blacklisted";
export const SONG_REMOVED_REASON_GENRE_BLOCKED = "genre_blocked";

export const DEFAULT_GENRE_LIST = [
  "Pop",
  "Rock",
  "Hip-Hop",
  "R&B",
  "Electronic",
  "Jazz",
  "Classical",
  "Country",
  "Metal",
  "Heavy Metal",
  "Death Metal",
  "Reggae",
  "Reggaeton",
  "K-Pop",
  "J-Pop",
  "Latin",
  "Indie",
  "Alternative",
  "Folk",
  "Blues",
] as const;

export const WEEKLY_SKIP_LIMIT = 1;

export const STREAK_DISPLAY_THRESHOLD = 3;

export const LEADERBOARD_TOP_N = 20;
export const LEADERBOARD_BROADCAST_DEBOUNCE_MS = 500;
export const HISTORY_DATES_LIMIT = 30;

export const SLACK_SIGNATURE_MAX_AGE_SECONDS = 300;

/** Audio stream sample rate in Hz */
export const AUDIO_STREAM_SAMPLE_RATE = 48_000;

/** Audio stream channel count (stereo) */
export const AUDIO_STREAM_CHANNELS = 2;

/** Default Opus encoding bitrate in bps */
export const AUDIO_STREAM_BITRATE = 160_000;

/** Milliseconds of audio to prebuffer on the server before flushing to all clients */
export const AUDIO_PREBUFFER_MS = 500;

/** Maximum audio buffer in milliseconds (drop oldest on overflow) */
export const AUDIO_MAX_BUFFER_MS = 5_000;

/** Target milliseconds of audio scheduled ahead of current time */
export const AUDIO_SCHEDULED_AHEAD_MS = 1_500;

/** AudioContext scheduling lead time to avoid immediate-start glitches */
export const AUDIO_START_SCHEDULE_LEAD_MS = 90;

/** Client startup buffer before beginning playback (0 = no extra client prebuffer) */
export const AUDIO_CLIENT_START_BUFFER_MS = 120;

/**
 * Progress bar compensation offset in seconds.
 * Native audio playback no longer needs a client-side wall-clock fudge factor.
 */
export const AUDIO_PROGRESS_OFFSET_S = 0;

/**
 * Interval for coalescing FFmpeg chunks before flushing to HTTP clients (ms).
 * FFmpeg produces small chunks at high frequency. Broadcasting each one
 * individually creates excessive TCP overhead and event-loop churn. Instead,
 * chunks are accumulated and flushed as a single coalesced buffer every
 * AUDIO_FLUSH_INTERVAL_MS, reducing writes and smoothing delivery jitter.
 */
export const AUDIO_FLUSH_INTERVAL_MS = 25;

/** yt-dlp extraction timeout in milliseconds (safety net; yt-dlp's own --socket-timeout handles stalls) */
export const YT_DLP_TIMEOUT_MS = 60_000;

/** Maximum FFmpeg auto-retry count on premature ending */
export const FFMPEG_MAX_RETRIES = 3;

/** Maximum yt-dlp extraction retries before broadcasting error */
export const YT_DLP_EXTRACTION_MAX_RETRIES = 2;

/** Delay between yt-dlp extraction retries in milliseconds */
export const YT_DLP_EXTRACTION_RETRY_DELAY_MS = 1_500;

/** Grace period after expected song duration before force-killing FFmpeg (ms) */
export const FFMPEG_GRACE_PERIOD_MS = 30_000;

/**
 * Maximum seconds of audio the server may send ahead of real-time.
 * Removing FFmpeg's -re flag lets it transcode faster than 1×. This
 * budget caps how far ahead it can get, bounding memory to
 * ~(budget × bitrate / 8) bytes (~1.2 MB at 60 s / 160 kbps).
 * Short songs that finish before the budget is reached are unaffected.
 */
export const AUDIO_LOOKAHEAD_BUDGET_S = 60;

/** Base delay for client HTTP stream reconnection with exponential backoff (ms) */
export const AUDIO_STREAM_RECONNECT_BASE_MS = 1_000;

/** Maximum delay between client reconnection attempts (ms) */
export const AUDIO_STREAM_RECONNECT_MAX_MS = 15_000;

/** Maximum consecutive fast reconnection attempts before switching to slow retry */
export const AUDIO_STREAM_MAX_RECONNECT_ATTEMPTS = 5;

/** Interval between slow background retries after fast attempts are exhausted (ms).
 * Keeps trying indefinitely so the stream recovers without manual tap. */
export const AUDIO_STREAM_SLOW_RETRY_MS = 30_000;

/** Watchdog timeout: abort HTTP stream if no data arrives within this duration
 * during active playback. Detects silently-dropped connections (common on mobile). */
export const AUDIO_STREAM_WATCHDOG_MS = 8_000;

/** Maximum stall duration (seconds) that buffer-underrun recovery will compensate.
 * Stalls longer than this are capped to avoid overshooting into un-buffered territory. */
export const AUDIO_MAX_STALL_COMPENSATION_S = 5;

/** Extra forward seek (seconds) applied on stream start to compensate for the
 * browser's internal audio output pipeline latency. The HTML5 <audio> element
 * buffers decoded audio before it reaches speakers, so audio.currentTime
 * runs ahead of what the user actually hears. This offset keeps all clients
 * hearing the same sample despite that hidden delay. */
export const AUDIO_PIPELINE_COMPENSATION_S = 0.3;

export const ACHIEVEMENT_META: Record<
  AchievementType,
  {
    name: string;
    description: string;
    icon: string;
    color: string;
    iconBg: string;
  }
> = {
  dj_of_week: {
    name: "DJ of the Week",
    description: "Most votes received on your songs",
    icon: "trophy",
    color: "#F5A623",
    iconBg: "#2D1F00",
  },
  crowd_pleaser: {
    name: "Crowd Pleaser",
    description: "Added the most popular song of the week",
    icon: "star",
    color: "#1DB954",
    iconBg: "#1A2D1A",
  },
  early_bird: {
    name: "Early Bird",
    description: "First vote of the day, 5 days in a row",
    icon: "sunrise",
    color: "#E88AED",
    iconBg: "#2D1A2A",
  },
  streak_keeper: {
    name: "Streak Master",
    description: "Voted 30 consecutive days",
    icon: "flame",
    color: "#FF6B35",
    iconBg: "#2D1A0A",
  },
  genre_master: {
    name: "Music Explorer",
    description: "Voted for 10 different genres",
    icon: "music",
    color: "#64B5F6",
    iconBg: "#0A1A2D",
  },
  hot_streak: {
    name: "Trendsetter",
    description: "3 songs you added reached #1",
    icon: "sparkles",
    color: "#7B68EE",
    iconBg: "#1A1A2D",
  },
  comeback_kid: {
    name: "Comeback Kid",
    description: "Your song rose from bottom half to #1",
    icon: "undo-2",
    color: "#E88AED",
    iconBg: "#2D1A2A",
  },
};

// ── Demo mode ──────────────────────────────────────────────────────────
export const DEMO_USER_IDS = {
  DJ_PHOENIX: "UDEMO001",
  MELODY_QUEEN: "UDEMO002",
  BASS_DROP: "UDEMO003",
  CHILL_VIBES: "UDEMO004",
  DEMO_ADMIN: "UDEMO005",
} as const;

export const DEMO_SONG_COUNT = 13;
export const DEMO_USER_COUNT = 5;

// ── Guided demo ───────────────────────────────────────────────────────
/** Guided demo flow IDs */
export const GUIDED_DEMO_FLOWS = {
  SUBMIT_SONG: "submit-song",
  VOTE_ON_SONGS: "vote-on-songs",
  EXPLORE_LEADERBOARD: "explore-leaderboard",
  FLAG_A_SONG: "flag-a-song",
  ADMIN_FLAGGED_SONGS: "admin-flagged-songs",
  ADMIN_BLACKLIST_GENRES: "admin-blacklist-genres",
} as const;

/** CSS selector data attribute used by guided demo to target elements */
export const DEMO_TARGET_ATTR = "data-demo-target" as const;

// ── Jamming list ─────────────────────────────────────────────────────
/** Debounce interval for broadcasting listener list updates (ms) */
export const LISTENER_BROADCAST_DEBOUNCE_MS = 2000;

/** Max stacked avatars shown in the listener badge */
export const LISTENER_BADGE_MAX_AVATARS = 3;

// ── Queue reorder ─────────────────────────────────────────────────────
/** Debounce interval for saving reordered queue positions (ms) */
export const REORDER_SAVE_DEBOUNCE_MS = 300;

// ── YouTube Cookies ─────────────────────────────────────────────────
/** Maximum cookies.txt file size in bytes (100KB) */
export const COOKIES_MAX_FILE_SIZE_BYTES = 100 * 1024;

/** YouTube video ID used to validate cookies (always-available public video) */
export const COOKIES_VALIDATION_VIDEO_ID = "dQw4w9WgXcQ";

/** Timeout for yt-dlp cookie validation in milliseconds */
export const COOKIES_VALIDATION_TIMEOUT_MS = 30_000;

export const FEATURE_REQUEST_TITLE_MAX = 100;
export const FEATURE_REQUEST_DESCRIPTION_MAX = 2000;

// ── Voice Bot ────────────────────────────────────────────────────────
/** Minimum time between announcements to avoid rapid-fire TTS (ms) */
export const VOICE_BOT_SKIP_THRESHOLD_MS = 10_000;

/** Maximum number of cached TTS audio entries */
export const VOICE_BOT_CACHE_MAX_SIZE = 50;

/** Default voice bot playback volume (1.0 = 100%) */
export const VOICE_BOT_DEFAULT_VOLUME = 1.0;

/** Maximum voice bot playback volume */
export const VOICE_BOT_MAX_VOLUME = 1.5;

/** Duration of music crossfade when voice announcement plays (seconds) */
export const VOICE_BOT_CROSSFADE_DURATION_S = 2;

/** Music volume during voice announcement (fraction of normal) */
export const VOICE_BOT_CROSSFADE_START_VOLUME = 0.2;

// ── Song Reactions ────────────────────────────────────────────────────
/** Maximum byte-length for a single emoji reaction (compound emojis like flags) */
export const REACTION_EMOJI_MAX_LENGTH = 32;

/** Maximum total bytes buffered in memory per video session (200MB) */
export const VIDEO_SEGMENT_BUFFER_MAX_BYTES = 200 * 1024 * 1024;

/** Minimum media segments buffered before broadcasting video:ready */
export const VIDEO_PREBUFFER_SEGMENT_COUNT = 3;

/** Maximum CDN reconnect attempts before giving up */
export const VIDEO_CDN_RECONNECT_MAX_RETRIES = 3;

/** Seconds to seek backward from elapsed position on reconnect (keyframe safety margin) */
export const VIDEO_CDN_RECONNECT_SEEK_MARGIN_S = 5;

/** Fraction of song duration after which a non-zero exit is treated as "finished" (0.9 = 90%) */
export const VIDEO_CDN_NEAR_COMPLETE_THRESHOLD = 0.9;

export const DICEBEAR_BASE = "https://api.dicebear.com/9.x";
/** @deprecated Use DICEBEAR_BASE with AVATAR_STYLES */
export const DICEBEAR_BASE_URL = "https://api.dicebear.com/9.x/fun-emoji/svg";
export const AVATAR_STYLES = [
  "fun-emoji",
  "thumbs",
  "pixel-art",
  "bottts",
  "shapes",
  "adventurer",
] as const;
export type AvatarStyle = (typeof AVATAR_STYLES)[number];
