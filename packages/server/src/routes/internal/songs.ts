import type {
  FlagResult,
  MuteSongResult,
  RecentAddition,
  SongPreview,
  TodayCount,
  UnflagResult,
} from "@music-player/shared";
import { RECENT_ADDITIONS_LIMIT, SONG_REMOVED_REASON_FLAGGED } from "@music-player/shared";
import { Hono } from "hono";
import { z } from "zod";
import { addSongCore, extractYoutubeId } from "../../lib/add-song.js";
import {
  broadcastFlaggedUpdated,
  broadcastQueueUpdated,
  broadcastSongRemoved,
  getRankedSongs,
} from "../../lib/broadcast.js";
import db from "../../lib/db.js";
import type { AdminEnv } from "../../lib/middleware.js";
import { authMiddleware } from "../../lib/middleware.js";
import { checkNowPlaying } from "../../lib/now-playing.js";
import {
  getAppState,
  getDailySongLimit,
  getFlagThreshold,
  postToMusic,
  setAppState,
} from "../../lib/slack-notify.js";
import { stopAudio } from "../../lib/stream-session.js";
import { todayHCM } from "../../lib/time.js";
import { validate, validateBody } from "../../lib/validate.js";
import { fetchVideoMetadata, searchYouTubeVideos } from "../../lib/youtube.js";

const app = new Hono<AdminEnv>();

// ── Songs routes ──────────────────────────────────────────────────────

const previewSchema = z.object({
  youtube_url: z.string().url("Invalid YouTube URL"),
});

const searchSongsSchema = z.object({
  query: z.string().trim().min(2, "Search query must be at least 2 characters"),
});

app.post("/search", async (c) => {
  const [data, error] = await validate(searchSongsSchema, c);
  if (error) return error;

  try {
    const results = await searchYouTubeVideos(data.query, 10);
    return c.json({ success: true, data: results });
  } catch (err) {
    const message = err instanceof Error ? err.message : "YouTube search failed";
    return c.json({ success: false, error: message }, 503);
  }
});

app.post("/preview", async (c) => {
  const [data, error] = await validate(previewSchema, c);
  if (error) return error;

  const youtubeId = extractYoutubeId(data.youtube_url);
  if (!youtubeId) {
    return c.json({ success: false, error: "Invalid YouTube URL" }, 400);
  }

  const metadata = await fetchVideoMetadata(youtubeId);
  if (!metadata) {
    return c.json({ success: false, error: "Video not found or unavailable" }, 400);
  }

  const preview: SongPreview = {
    youtube_id: youtubeId,
    title: metadata.title,
    thumbnail_url: metadata.thumbnail_url,
    embeddable: metadata.embeddable,
    duration_seconds: metadata.duration_seconds,
  };

  return c.json({ success: true, data: preview });
});

const addSongSchema = z.object({
  youtube_url: z.string().url("Invalid YouTube URL"),
  genre: z.string().optional(),
});

app.use("/add", authMiddleware);

app.post("/add", async (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(addSongSchema, body, c);
  if (error) return error;

  const result = await addSongCore(user.slack_id, data);
  if (!result.success) {
    return c.json({ success: false, error: result.error }, result.status);
  }

  return c.json({ success: true, data: result.song });
});

app.use("/today-count", authMiddleware);

app.post("/today-count", (c) => {
  const user = c.get("user");
  const today = todayHCM();

  const row = db
    .prepare(
      "SELECT COUNT(*) as count FROM songs WHERE added_by = ?1 AND date = ?2 AND (status = 'active' OR (status = 'removed' AND played = 1))",
    )
    .get(user.slack_id, today) as { count: number };

  const result: TodayCount = { count: row.count, limit: user.is_admin ? 0 : getDailySongLimit() };
  return c.json({ success: true, data: result });
});

const removeSongSchema = z.object({
  song_id: z.number().int().positive(),
});

app.use("/remove", authMiddleware);

app.post("/remove", (c): Response => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(removeSongSchema, body, c);
  if (error) return error;

  const today = todayHCM();

  const row = db
    .prepare(`SELECT id, added_by FROM songs WHERE id = ?1 AND date = ?2 AND status = 'active'`)
    .get(data.song_id, today) as { id: number; added_by: string } | null;

  if (!row) {
    return c.json({ success: false, error: "Song not found in today's active queue" }, 404);
  }

  if (row.added_by !== user.slack_id) {
    return c.json({ success: false, error: "Forbidden" }, 403);
  }

  const nowPlayingId = getAppState("now_playing_id");
  if (nowPlayingId === String(data.song_id)) {
    return c.json({ success: false, error: "Cannot remove the currently playing song" }, 409);
  }

  db.prepare(`UPDATE songs SET status = 'removed' WHERE id = ?1`).run(data.song_id);

  broadcastSongRemoved(String(data.song_id), "user_removed");
  broadcastQueueUpdated(getRankedSongs());

  return c.json({ success: true });
});

app.use("/recent", authMiddleware);

app.post("/recent", (c) => {
  const _user = c.get("user");
  const today = todayHCM();

  const rows = db
    .prepare(
      `SELECT s.title, s.thumbnail_url, COALESCE(u.alias_name, u.display_name) as added_by, s.created_at
       FROM songs s
       JOIN users u ON u.slack_id = s.added_by
       WHERE s.date = ?1
       ORDER BY s.created_at DESC
       LIMIT ?2`,
    )
    .all(today, RECENT_ADDITIONS_LIMIT) as RecentAddition[];

  return c.json({ success: true, data: rows });
});

// ── Songs/flag routes ──────────────────────────────────────────────

app.use("/flag", authMiddleware);

const flagSongSchema = z.object({
  song_id: z.number().int().positive(),
  reason: z.string().max(500).optional(),
});

app.post("/flag", async (c): Promise<Response> => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(flagSongSchema, body, c);
  if (error) return error;

  const song = db
    .prepare(`SELECT id, added_by, status FROM songs WHERE id = ?1`)
    .get(data.song_id) as { id: number; added_by: string; status: string } | null;

  if (!song) {
    return c.json({ success: false, error: "Song not found" }, 404);
  }

  if (song.added_by === user.slack_id) {
    return c.json({ success: false, error: "Cannot flag your own song" }, 403);
  }

  const existing = db
    .prepare(`SELECT 1 FROM flags WHERE song_id = ?1 AND user_id = ?2`)
    .get(data.song_id, user.slack_id);

  if (existing) {
    return c.json({ success: false, error: "Already flagged" }, 409);
  }

  db.prepare(`INSERT INTO flags (song_id, user_id, reason) VALUES (?1, ?2, ?3)`).run(
    data.song_id,
    user.slack_id,
    data.reason ?? null,
  );

  const row = db
    .prepare(`SELECT COUNT(*) as count FROM flags WHERE song_id = ?1`)
    .get(data.song_id) as { count: number };

  const flagCount = row.count;
  let suspended = false;

  if (flagCount >= getFlagThreshold() && song.status === "active") {
    db.prepare(`UPDATE songs SET status = 'suspended' WHERE id = ?1`).run(data.song_id);
    suspended = true;

    // If the suspended song is currently playing, stop it and advance to next
    const nowPlayingId = getAppState("now_playing_id");
    if (nowPlayingId === String(data.song_id)) {
      stopAudio();
      setAppState("now_playing_id", "");
      void checkNowPlaying(postToMusic, { isAutoAdvance: true });
    }

    broadcastSongRemoved(String(data.song_id), SONG_REMOVED_REASON_FLAGGED);
    broadcastQueueUpdated(getRankedSongs());
  }

  broadcastFlaggedUpdated();

  return c.json({
    success: true,
    data: { flag_count: flagCount, suspended } satisfies FlagResult,
  });
});

const flagCountSchema = z.object({
  song_id: z.number().int().positive(),
});

app.post("/flag-count", async (c): Promise<Response> => {
  const [data, error] = await validate(flagCountSchema, c);
  if (error) return error;

  const row = db
    .prepare(`SELECT COUNT(*) as count FROM flags WHERE song_id = ?1`)
    .get(data.song_id) as { count: number };

  return c.json({ success: true, data: { count: row.count } });
});

// ── Songs/unflag routes ──────────────────────────────────────────────

app.use("/unflag", authMiddleware);

const unflagSongSchema = z.object({
  song_id: z.number().int().positive(),
});

app.post("/unflag", async (c): Promise<Response> => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(unflagSongSchema, body, c);
  if (error) return error;

  const song = db.prepare(`SELECT id FROM songs WHERE id = ?1`).get(data.song_id) as {
    id: number;
  } | null;

  if (!song) {
    return c.json({ success: false, error: "Song not found" }, 404);
  }

  const existing = db
    .prepare(`SELECT 1 FROM flags WHERE song_id = ?1 AND user_id = ?2`)
    .get(data.song_id, user.slack_id);

  if (!existing) {
    return c.json({ success: false, error: "Not flagged" }, 404);
  }

  db.prepare(`DELETE FROM flags WHERE song_id = ?1 AND user_id = ?2`).run(
    data.song_id,
    user.slack_id,
  );

  const row = db
    .prepare(`SELECT COUNT(*) as count FROM flags WHERE song_id = ?1`)
    .get(data.song_id) as { count: number };

  broadcastFlaggedUpdated();

  return c.json({
    success: true,
    data: { flag_count: row.count } satisfies UnflagResult,
  });
});

// ── Songs/mute routes ──────────────────────────────────────────────

app.use("/mute", authMiddleware);

const muteSongSchema = z.object({
  song_id: z.number().int().positive(),
});

app.post("/mute", async (c): Promise<Response> => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(muteSongSchema, body, c);
  if (error) return error;

  const song = db.prepare(`SELECT id, youtube_id FROM songs WHERE id = ?1`).get(data.song_id) as {
    id: number;
    youtube_id: string;
  } | null;

  if (!song) {
    return c.json({ success: false, error: "Song not found" }, 404);
  }

  db.prepare(`INSERT OR IGNORE INTO user_muted_songs (user_id, youtube_id) VALUES (?1, ?2)`).run(
    user.slack_id,
    song.youtube_id,
  );

  return c.json({
    success: true,
    data: { youtube_id: song.youtube_id } satisfies MuteSongResult,
  });
});

// ── Songs/unmute routes ────────────────────────────────────────────

app.use("/unmute", authMiddleware);

const unmuteSongSchema = z.object({
  youtube_id: z.string().min(1),
});

app.post("/unmute", async (c): Promise<Response> => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(unmuteSongSchema, body, c);
  if (error) return error;

  db.prepare(`DELETE FROM user_muted_songs WHERE user_id = ?1 AND youtube_id = ?2`).run(
    user.slack_id,
    data.youtube_id,
  );

  return c.json({ success: true });
});

export { app as songsRoutes };
