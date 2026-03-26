import type { BulkResolveResult, FlagDetail } from "@music-player/shared";
import { POINTS_SONG_SUSPENDED_CLAWBACK } from "@music-player/shared";
import { Hono } from "hono";
import { z } from "zod";
import {
  broadcastFlaggedUpdated,
  broadcastQueueUpdated,
  getRankedSongs,
  scheduleDebouncedLeaderboardBroadcast,
} from "../../lib/broadcast.js";
import db from "../../lib/db.js";
import type { AdminEnv } from "../../lib/middleware.js";
import { checkNowPlaying } from "../../lib/now-playing.js";
import { awardPoints } from "../../lib/points.js";
import { getAppState, postToMusic, setAppState } from "../../lib/slack-notify.js";
import { stopAudio } from "../../lib/stream-session.js";
import { validateBody } from "../../lib/validate.js";

const app = new Hono<AdminEnv>();

// ── Admin flagged routes ──────────────────────────────────────────────

const flaggedListSchema = z.object({
  session_id: z.string().uuid(),
});

app.post("/list", (c) => {
  const body = c.get("body");
  const [, error] = validateBody(flaggedListSchema, body, c);
  if (error) return error;

  const rows = db
    .prepare(
      `SELECT
         s.id,
         s.youtube_id,
         s.title,
         s.thumbnail_url,
         s.added_by,
         s.status,
         COALESCE(u.alias_name, u.display_name) AS added_by_name,
         COUNT(f.song_id) AS flag_count,
         GROUP_CONCAT(CASE WHEN f.reason IS NOT NULL THEN f.reason ELSE NULL END) AS flag_reasons,
         s.created_at
       FROM songs s
       LEFT JOIN users u ON u.slack_id = s.added_by
       INNER JOIN flags f ON f.song_id = s.id
       WHERE s.status IN ('suspended', 'active')
       GROUP BY s.id
       ORDER BY flag_count DESC, s.created_at DESC`,
    )
    .all() as Array<{
    id: number;
    youtube_id: string;
    title: string;
    thumbnail_url: string | null;
    added_by: string;
    added_by_name: string | null;
    status: string;
    flag_count: number;
    flag_reasons: string | null;
    created_at: string;
  }>;

  const songs = rows.map((row) => ({
    id: row.id,
    youtube_id: row.youtube_id,
    title: row.title,
    thumbnail_url: row.thumbnail_url,
    added_by: row.added_by,
    added_by_name: row.added_by_name ?? row.added_by,
    status: row.status,
    flag_count: row.flag_count,
    flag_reasons: row.flag_reasons ?? "",
    created_at: row.created_at,
  }));

  return c.json({ success: true, data: songs });
});

const flaggedResolveSchema = z.object({
  session_id: z.string().uuid(),
  song_id: z.number().int().positive(),
  action: z.enum(["remove", "reinstate"]),
});

app.post("/resolve", (c) => {
  const body = c.get("body");
  const [data, error] = validateBody(flaggedResolveSchema, body, c);
  if (error) return error;

  const song = db
    .prepare(`SELECT id, youtube_id, title, added_by, status FROM songs WHERE id = ?1`)
    .get(data.song_id) as {
    id: number;
    youtube_id: string;
    title: string;
    added_by: string;
    status: string;
  } | null;

  if (!song) {
    return c.json({ success: false, error: "Song not found" }, 404);
  }

  if (song.status !== "suspended" && song.status !== "active") {
    return c.json({ success: false, error: "Song cannot be resolved in its current state" }, 409);
  }

  const user = c.get("user");

  if (data.action === "remove") {
    // Set song status to blacklisted
    db.prepare(`UPDATE songs SET status = 'blacklisted' WHERE id = ?1`).run(data.song_id);

    // If the removed song is currently playing, stop it and advance to next
    const nowPlayingId = getAppState("now_playing_id");
    if (nowPlayingId === String(data.song_id)) {
      stopAudio();
      setAppState("now_playing_id", "");
      void checkNowPlaying(postToMusic, { isAutoAdvance: true });
    }

    // Add to blacklisted_songs to prevent future re-submission (upsert)
    db.prepare(
      `INSERT OR IGNORE INTO blacklisted_songs (youtube_id, title, blocked_by, reason)
       VALUES (?1, ?2, ?3, 'Removed via flagged review')`,
    ).run(song.youtube_id, song.title, user.slack_id);

    awardPoints(
      song.added_by,
      POINTS_SONG_SUSPENDED_CLAWBACK,
      "song_suspended_clawback",
      String(data.song_id),
    );
    scheduleDebouncedLeaderboardBroadcast();
  } else {
    // Reinstate: set status back to active
    db.prepare(`UPDATE songs SET status = 'active' WHERE id = ?1`).run(data.song_id);

    // Clear all flags for this song
    db.prepare(`DELETE FROM flags WHERE song_id = ?1`).run(data.song_id);
  }

  broadcastFlaggedUpdated();
  broadcastQueueUpdated(getRankedSongs());

  return c.json({ success: true, data: { song_id: data.song_id, action: data.action } });
});

// ── Admin flagged detail ──────────────────────────────────────────────

const flaggedDetailSchema = z.object({
  session_id: z.string().uuid(),
  song_id: z.number().int().positive(),
});

app.post("/detail", (c) => {
  const body = c.get("body");
  const [data, error] = validateBody(flaggedDetailSchema, body, c);
  if (error) return error;

  const rows = db
    .prepare(
      `SELECT
         f.user_id,
         COALESCE(u.alias_name, u.display_name) AS display_name,
         u.avatar_url,
         f.reason,
         f.created_at
       FROM flags f
       LEFT JOIN users u ON u.slack_id = f.user_id
       WHERE f.song_id = ?1
       ORDER BY f.created_at ASC`,
    )
    .all(data.song_id) as Array<{
    user_id: string;
    display_name: string | null;
    avatar_url: string | null;
    reason: string | null;
    created_at: string;
  }>;

  const flaggers: FlagDetail[] = rows.map((row) => ({
    user_id: row.user_id,
    display_name: row.display_name ?? row.user_id,
    avatar_url: row.avatar_url,
    reason: row.reason,
    created_at: row.created_at,
  }));

  return c.json({ success: true, data: flaggers });
});

// ── Admin flagged bulk-resolve ────────────────────────────────────────

const flaggedBulkResolveSchema = z.object({
  session_id: z.string().uuid(),
  song_ids: z.array(z.number().int().positive()).min(1),
  action: z.enum(["remove", "reinstate"]),
});

app.post("/bulk-resolve", (c) => {
  const body = c.get("body");
  const [data, error] = validateBody(flaggedBulkResolveSchema, body, c);
  if (error) return error;

  const user = c.get("user");

  let resolved = 0;
  let failed = 0;

  for (const songId of data.song_ids) {
    const song = db
      .prepare(`SELECT id, youtube_id, title, added_by, status FROM songs WHERE id = ?1`)
      .get(songId) as {
      id: number;
      youtube_id: string;
      title: string;
      added_by: string;
      status: string;
    } | null;

    if (!song || (song.status !== "suspended" && song.status !== "active")) {
      failed++;
      continue;
    }

    if (data.action === "remove") {
      db.prepare(`UPDATE songs SET status = 'blacklisted' WHERE id = ?1`).run(songId);

      // If the removed song is currently playing, stop it and advance to next
      const nowPlayingId = getAppState("now_playing_id");
      if (nowPlayingId === String(songId)) {
        stopAudio();
        setAppState("now_playing_id", "");
        void checkNowPlaying(postToMusic, { isAutoAdvance: true });
      }

      db.prepare(
        `INSERT OR IGNORE INTO blacklisted_songs (youtube_id, title, blocked_by, reason)
         VALUES (?1, ?2, ?3, 'Removed via flagged review')`,
      ).run(song.youtube_id, song.title, user.slack_id);
      awardPoints(
        song.added_by,
        POINTS_SONG_SUSPENDED_CLAWBACK,
        "song_suspended_clawback",
        String(songId),
      );
    } else {
      db.prepare(`UPDATE songs SET status = 'active' WHERE id = ?1`).run(songId);
      db.prepare(`DELETE FROM flags WHERE song_id = ?1`).run(songId);
    }

    resolved++;
  }

  if (data.action === "remove" && resolved > 0) {
    scheduleDebouncedLeaderboardBroadcast();
  }

  broadcastFlaggedUpdated();
  broadcastQueueUpdated(getRankedSongs());

  return c.json({ success: true, data: { resolved, failed } satisfies BulkResolveResult });
});

export { app as adminFlaggedRoutes };
