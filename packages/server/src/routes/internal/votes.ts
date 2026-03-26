import { POINTS_VOTE_RECEIVED } from "@music-player/shared";
import { Hono } from "hono";
import { z } from "zod";
import {
  broadcastQueueUpdated,
  getRankedSongs,
  scheduleDebouncedLeaderboardBroadcast,
} from "../../lib/broadcast.js";
import db from "../../lib/db.js";
import type { AdminEnv } from "../../lib/middleware.js";
import { authMiddleware } from "../../lib/middleware.js";
import { awardPoints } from "../../lib/points.js";
import { todayHCM } from "../../lib/time.js";
import { validateBody } from "../../lib/validate.js";
import { getNowPlayingId } from "./now-playing.js";

const app = new Hono<AdminEnv>();

// ── Votes routes ──────────────────────────────────────────────────────

app.use("/*", authMiddleware);

const toggleVoteSchema = z.object({
  song_id: z.number().int().positive(),
  vote_type: z.union([z.literal(1), z.literal(-1)]).default(1),
});

app.post("/toggle", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(toggleVoteSchema, body, c);
  if (error) return error;

  const voteType: 1 | -1 = data.vote_type ?? 1;

  const song = db.prepare(`SELECT id, added_by FROM songs WHERE id = ?1`).get(data.song_id) as {
    id: number;
    added_by: string;
  } | null;

  if (!song) {
    return c.json({ success: false, error: "Song not found" }, 404);
  }

  if (song.added_by === user.slack_id) {
    return c.json({ success: false, error: "Cannot vote for your own song" }, 403);
  }

  const nowPlayingId = getNowPlayingId();
  if (nowPlayingId !== null && nowPlayingId === data.song_id) {
    return c.json({ success: false, error: "Cannot vote on the currently playing song" }, 400);
  }

  const existing = db
    .prepare(`SELECT vote_type FROM votes WHERE song_id = ?1 AND user_id = ?2`)
    .get(data.song_id, user.slack_id) as { vote_type: number } | null;

  let voted: boolean;

  if (existing) {
    if (existing.vote_type === voteType) {
      // Same vote type → remove vote
      db.prepare(`DELETE FROM votes WHERE song_id = ?1 AND user_id = ?2`).run(
        data.song_id,
        user.slack_id,
      );
      if (voteType === 1) {
        awardPoints(song.added_by, -POINTS_VOTE_RECEIVED, "vote_removed", String(data.song_id));
      }
      voted = false;
    } else {
      // Different vote type → switch vote
      db.prepare(
        `UPDATE votes SET vote_type = ?3, created_at = datetime('now') WHERE song_id = ?1 AND user_id = ?2`,
      ).run(data.song_id, user.slack_id, voteType);
      if (voteType === 1) {
        // Switched from downvote to upvote
        awardPoints(song.added_by, POINTS_VOTE_RECEIVED, "vote_received", String(data.song_id));
      } else {
        // Switched from upvote to downvote
        awardPoints(song.added_by, -POINTS_VOTE_RECEIVED, "vote_removed", String(data.song_id));
      }
      voted = true;
    }
  } else {
    // No existing vote → insert
    db.prepare(`INSERT INTO votes (song_id, user_id, vote_type) VALUES (?1, ?2, ?3)`).run(
      data.song_id,
      user.slack_id,
      voteType,
    );
    if (voteType === 1) {
      awardPoints(song.added_by, POINTS_VOTE_RECEIVED, "vote_received", String(data.song_id));
    }
    voted = true;
  }

  scheduleDebouncedLeaderboardBroadcast();

  // Clear custom sort position so the song re-enters vote-based ordering
  db.prepare(`UPDATE songs SET sort_position = NULL WHERE id = ?1`).run(data.song_id);

  const row = db
    .prepare(`SELECT COALESCE(SUM(vote_type), 0) as count FROM votes WHERE song_id = ?1`)
    .get(data.song_id) as { count: number };

  broadcastQueueUpdated(getRankedSongs());

  return c.json({
    success: true,
    data: { voted, vote_type: voteType, vote_count: row.count },
  });
});

const songsTodaySchema = z.object({
  filter: z.enum(["hot", "rising", "new", "all"]),
});

app.post("/songs-today", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(songsTodaySchema, body, c);
  if (error) return error;

  const today = todayHCM();

  type SongRow = {
    id: number;
    youtube_id: string;
    title: string;
    thumbnail_url: string | null;
    added_by: string;
    added_by_name: string | null;
    date: string;
    status: string;
    created_at: string;
    vote_count: number;
    user_voted: number;
    user_downvoted: number;
    is_own_song: number;
    user_flagged: number;
  };

  let rows: SongRow[];

  if (data.filter === "rising") {
    rows = db
      .prepare(
        `SELECT
           s.id, s.youtube_id, s.title, s.thumbnail_url, s.added_by, COALESCE(u.alias_name, u.display_name) AS added_by_name, s.date, s.status, s.created_at,
           COALESCE(SUM(v.vote_type), 0) AS vote_count,
           MAX(CASE WHEN v.user_id = ?1 AND v.vote_type = 1 THEN 1 ELSE 0 END) AS user_voted,
           MAX(CASE WHEN v.user_id = ?1 AND v.vote_type = -1 THEN 1 ELSE 0 END) AS user_downvoted,
           CASE WHEN s.added_by = ?1 THEN 1 ELSE 0 END AS is_own_song,
           COUNT(DISTINCT rv.user_id) AS recent_votes,
           MAX(CASE WHEN f.user_id = ?1 THEN 1 ELSE 0 END) AS user_flagged
         FROM songs s
         LEFT JOIN users u ON u.slack_id = s.added_by
         LEFT JOIN votes v ON v.song_id = s.id
         LEFT JOIN votes rv ON rv.song_id = s.id AND rv.created_at > datetime('now', '-30 minutes')
         LEFT JOIN flags f ON f.song_id = s.id
         WHERE s.date = ?2 AND s.status = 'active'
         GROUP BY s.id
         ORDER BY recent_votes DESC, s.created_at ASC`,
      )
      .all(user.slack_id, today) as SongRow[];
  } else {
    const orderBy =
      data.filter === "new"
        ? "s.created_at DESC"
        : "vote_count DESC, s.played ASC, s.created_at ASC";

    rows = db
      .prepare(
        `SELECT
           s.id, s.youtube_id, s.title, s.thumbnail_url, s.added_by, COALESCE(u.alias_name, u.display_name) AS added_by_name, s.date, s.status, s.created_at,
           COALESCE(SUM(v.vote_type), 0) AS vote_count,
           MAX(CASE WHEN v.user_id = ?1 AND v.vote_type = 1 THEN 1 ELSE 0 END) AS user_voted,
           MAX(CASE WHEN v.user_id = ?1 AND v.vote_type = -1 THEN 1 ELSE 0 END) AS user_downvoted,
           CASE WHEN s.added_by = ?1 THEN 1 ELSE 0 END AS is_own_song,
           MAX(CASE WHEN f.user_id = ?1 THEN 1 ELSE 0 END) AS user_flagged
         FROM songs s
         LEFT JOIN users u ON u.slack_id = s.added_by
         LEFT JOIN votes v ON v.song_id = s.id
         LEFT JOIN flags f ON f.song_id = s.id
         WHERE s.date = ?2 AND s.status = 'active'
         GROUP BY s.id
         ORDER BY ${orderBy}`,
      )
      .all(user.slack_id, today) as SongRow[];
  }

  return c.json({
    success: true,
    data: rows.map((row) => ({
      id: row.id,
      youtube_id: row.youtube_id,
      title: row.title,
      thumbnail_url: row.thumbnail_url,
      added_by: row.added_by,
      added_by_name: row.added_by_name ?? row.added_by,
      date: row.date,
      status: row.status,
      created_at: row.created_at,
      vote_count: row.vote_count,
      user_voted: row.user_voted === 1,
      user_downvoted: row.user_downvoted === 1,
      is_own_song: row.is_own_song === 1,
      user_flagged: row.user_flagged === 1,
    })),
  });
});

app.post("/my-votes-today", (c) => {
  const user = c.get("user");
  const today = todayHCM();

  const row = db
    .prepare(
      `SELECT COUNT(*) as count
       FROM votes v
       JOIN songs s ON s.id = v.song_id
       WHERE v.user_id = ?1 AND s.date = ?2`,
    )
    .get(user.slack_id, today) as { count: number };

  return c.json({ success: true, data: { count: row.count } });
});

export { app as votesRoutes };
