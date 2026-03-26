import {
  SONG_REMOVED_REASON_BLACKLISTED,
  SONG_REMOVED_REASON_GENRE_BLOCKED,
} from "@music-player/shared";
import { Hono } from "hono";
import { z } from "zod";
import {
  broadcastBlacklistUpdated,
  broadcastQueueUpdated,
  broadcastSongRemoved,
  getRankedSongs,
} from "../../lib/broadcast.js";
import db from "../../lib/db.js";
import type { AdminEnv } from "../../lib/middleware.js";
import { checkNowPlaying } from "../../lib/now-playing.js";
import { getAppState, postToMusic, setAppState } from "../../lib/slack-notify.js";
import { stopAudio } from "../../lib/stream-session.js";
import { todayHCM } from "../../lib/time.js";
import { validateBody } from "../../lib/validate.js";

const app = new Hono<AdminEnv>();

// ── Admin blacklist songs routes ─────────────────────────────────────

const blacklistSongsListSchema = z.object({
  session_id: z.string().uuid(),
});

app.post("/songs/list", (c) => {
  const body = c.get("body");
  const [, error] = validateBody(blacklistSongsListSchema, body, c);
  if (error) return error;

  const rows = db
    .prepare(
      `SELECT bs.youtube_id, bs.title, bs.blocked_by, COALESCE(u.alias_name, u.display_name) AS blocked_by_name,
               bs.blocked_at, bs.reason
       FROM blacklisted_songs bs
       JOIN users u ON u.slack_id = bs.blocked_by
       ORDER BY bs.blocked_at DESC`,
    )
    .all() as Array<{
    youtube_id: string;
    title: string;
    blocked_by: string;
    blocked_by_name: string;
    blocked_at: string;
    reason: string | null;
  }>;

  return c.json({ success: true, data: rows });
});

const blacklistSongsAddSchema = z.object({
  youtube_id: z.string().min(1, "youtube_id is required"),
  title: z.string().min(1, "title is required"),
  reason: z.string().optional(),
});

app.post("/songs/add", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(blacklistSongsAddSchema, body, c);
  if (error) return error;

  const today = todayHCM();

  // Check for conflict
  const existing = db
    .prepare("SELECT youtube_id FROM blacklisted_songs WHERE youtube_id = ?1")
    .get(data.youtube_id);
  if (existing) {
    return c.json({ success: false, error: "Song is already blacklisted" }, 409);
  }

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO blacklisted_songs (youtube_id, title, blocked_by, blocked_at, reason)
     VALUES (?1, ?2, ?3, ?4, ?5)`,
  ).run(data.youtube_id, data.title, user.slack_id, now, data.reason ?? null);

  // Immediately blacklist today's matching songs
  db.prepare(
    `UPDATE songs SET status = 'blacklisted'
     WHERE youtube_id = ?1 AND date = ?2`,
  ).run(data.youtube_id, today);

  const blacklistedSongs = db
    .prepare(`SELECT id FROM songs WHERE youtube_id = ?1 AND date = ?2`)
    .all(data.youtube_id, today) as Array<{ id: number }>;

  // If any blacklisted song is currently playing, stop it and advance to next
  const nowPlayingId = getAppState("now_playing_id");
  if (nowPlayingId && blacklistedSongs.some((s) => String(s.id) === nowPlayingId)) {
    stopAudio();
    setAppState("now_playing_id", "");
    void checkNowPlaying(postToMusic, { isAutoAdvance: true });
  }

  for (const s of blacklistedSongs) {
    broadcastSongRemoved(String(s.id), SONG_REMOVED_REASON_BLACKLISTED);
  }
  broadcastQueueUpdated(getRankedSongs());
  broadcastBlacklistUpdated();

  return c.json({
    success: true,
    data: {
      youtube_id: data.youtube_id,
      title: data.title,
      blocked_by: user.slack_id,
      blocked_at: now,
      reason: data.reason ?? null,
    },
  });
});

const blacklistSongsRemoveSchema = z.object({
  youtube_id: z.string().min(1, "youtube_id is required"),
});

app.post("/songs/remove", (c) => {
  const body = c.get("body");
  const [data, error] = validateBody(blacklistSongsRemoveSchema, body, c);
  if (error) return error;

  const today = todayHCM();

  db.prepare("DELETE FROM blacklisted_songs WHERE youtube_id = ?1").run(data.youtube_id);

  // Reinstate today's matching songs (only if blacklisted, not suspended)
  db.prepare(
    `UPDATE songs SET status = 'active'
     WHERE youtube_id = ?1 AND date = ?2 AND status = 'blacklisted'`,
  ).run(data.youtube_id, today);

  broadcastBlacklistUpdated();
  broadcastQueueUpdated(getRankedSongs());

  return c.json({ success: true });
});

// ── Admin genre routes ────────────────────────────────────────────────

const blacklistGenresListSchema = z.object({
  session_id: z.string().uuid(),
});

app.post("/genres/list", (c) => {
  const body = c.get("body");
  const [, error] = validateBody(blacklistGenresListSchema, body, c);
  if (error) return error;

  const rows = db
    .prepare(
      `SELECT genre, blocked_by, blocked_at
       FROM blocked_genres
       ORDER BY genre ASC`,
    )
    .all() as Array<{ genre: string; blocked_by: string; blocked_at: string }>;

  return c.json({ success: true, data: rows });
});

const genreSetSchema = z.object({
  genre: z.string().min(1, "genre is required"),
  blocked: z.boolean(),
});

app.post("/genres/set", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(genreSetSchema, body, c);
  if (error) return error;

  const today = todayHCM();
  const normalizedGenre = data.genre.toLowerCase();

  if (data.blocked) {
    // Upsert: ignore if already blocked
    db.prepare(
      `INSERT OR IGNORE INTO blocked_genres (genre, blocked_by, blocked_at)
       VALUES (?1, ?2, ?3)`,
    ).run(data.genre, user.slack_id, new Date().toISOString());

    // Blacklist today's songs with matching genre (case-insensitive)
    db.prepare(
      `UPDATE songs SET status = 'blacklisted'
       WHERE date = ?1 AND LOWER(genre) = ?2`,
    ).run(today, normalizedGenre);

    const blockedRows = db
      .prepare(
        `SELECT id FROM songs WHERE date = ?1 AND LOWER(genre) = ?2 AND status = 'blacklisted'`,
      )
      .all(today, normalizedGenre) as Array<{ id: number }>;

    for (const s of blockedRows) {
      broadcastSongRemoved(String(s.id), SONG_REMOVED_REASON_GENRE_BLOCKED);
    }
    broadcastQueueUpdated(getRankedSongs());
    broadcastBlacklistUpdated();
  } else {
    db.prepare("DELETE FROM blocked_genres WHERE LOWER(genre) = LOWER(?1)").run(data.genre);

    // Reinstate today's matching songs (only if blacklisted by genre)
    db.prepare(
      `UPDATE songs SET status = 'active'
       WHERE date = ?1 AND LOWER(genre) = ?2 AND status = 'blacklisted'`,
    ).run(today, normalizedGenre);

    broadcastBlacklistUpdated();
    broadcastQueueUpdated(getRankedSongs());
  }

  const rows = db
    .prepare(
      `SELECT genre, blocked_by, blocked_at
       FROM blocked_genres
       ORDER BY genre ASC`,
    )
    .all() as Array<{ genre: string; blocked_by: string; blocked_at: string }>;

  return c.json({ success: true, data: { blocked_genres: rows } });
});

export { app as adminBlacklistRoutes };
