import type { PlaylistResponse, PlaylistSong, ReactionGroup } from "@music-player/shared";
import { FALLBACK_PLAYLIST_LIMIT, POINTS_SONG_PLAYED } from "@music-player/shared";
import { Hono } from "hono";
import { z } from "zod";
import { broadcastQueueUpdated, getRankedSongs } from "../../lib/broadcast.js";
import db from "../../lib/db.js";
import type { AdminEnv } from "../../lib/middleware.js";
import { authMiddleware } from "../../lib/middleware.js";
import { checkNowPlaying } from "../../lib/now-playing.js";
import { awardPoints } from "../../lib/points.js";
import { stopAudio } from "../../lib/stream-session.js";
import { todayHCM } from "../../lib/time.js";
import { validate } from "../../lib/validate.js";
import { nowPlayingRoutes } from "./now-playing.js";

const app = new Hono<AdminEnv>();

app.route("/", nowPlayingRoutes);

// ── Playlist routes ────────────────────────────────────────────────────

function getReactionsForSongs(songIds: number[]): Map<number, ReactionGroup[]> {
  if (songIds.length === 0) return new Map();
  type Row = { song_id: number; emoji: string; user_id: string };
  const placeholders = songIds.map((_, i) => `?${i + 1}`).join(",");
  const rows = db
    .prepare(
      `SELECT song_id, emoji, user_id FROM song_reactions WHERE song_id IN (${placeholders}) ORDER BY created_at ASC`,
    )
    .all(...songIds) as Row[];

  const map = new Map<number, Map<string, { count: number; user_ids: string[] }>>();
  for (const row of rows) {
    let emojiMap = map.get(row.song_id);
    if (!emojiMap) {
      emojiMap = new Map();
      map.set(row.song_id, emojiMap);
    }
    const existing = emojiMap.get(row.emoji);
    if (existing) {
      existing.count += 1;
      existing.user_ids.push(row.user_id);
    } else {
      emojiMap.set(row.emoji, { count: 1, user_ids: [row.user_id] });
    }
  }

  const result = new Map<number, ReactionGroup[]>();
  for (const [songId, emojiMap] of map) {
    result.set(
      songId,
      Array.from(emojiMap.entries()).map(([emoji, data]) => ({
        emoji,
        count: data.count,
        user_ids: data.user_ids,
      })),
    );
  }
  return result;
}

app.use("/today", authMiddleware);

app.post("/today", async (c): Promise<Response> => {
  const user = c.get("user");
  const today = todayHCM();

  // Use authenticated user_id for vote/flag filtering
  const userId = user.slack_id;

  const mutedRows = db
    .prepare(`SELECT youtube_id FROM user_muted_songs WHERE user_id = ?1`)
    .all(userId) as { youtube_id: string }[];
  const mutedYoutubeIds = mutedRows.map((r) => r.youtube_id);

  type PlaylistRow = {
    id: number;
    youtube_id: string;
    title: string;
    thumbnail_url: string | null;
    added_by: string;
    added_by_name: string;
    vote_count: number;
    created_at: string;
    duration_seconds: number | null;
    user_flagged: number;
    user_voted: number;
    user_downvoted: number;
    is_skipped: number;
    played: number;
    sort_position: number | null;
  };

  const rows = db
    .prepare(
      `SELECT
         s.id, s.youtube_id, s.title, s.thumbnail_url,
         s.added_by,
         COALESCE(u.alias_name, u.display_name) AS added_by_name,
         COALESCE(SUM(v.vote_type), 0) AS vote_count,
         s.created_at,
         s.duration_seconds,
         s.played,
         s.sort_position,
         MAX(CASE WHEN f.user_id = ?1 THEN 1 ELSE 0 END) AS user_flagged,
         MAX(CASE WHEN v.user_id = ?1 AND v.vote_type = 1 THEN 1 ELSE 0 END) AS user_voted,
         MAX(CASE WHEN v.user_id = ?1 AND v.vote_type = -1 THEN 1 ELSE 0 END) AS user_downvoted,
         CASE WHEN sk.song_id IS NOT NULL THEN 1 ELSE 0 END AS is_skipped
       FROM songs s
       LEFT JOIN votes v ON v.song_id = s.id
       LEFT JOIN flags f ON f.song_id = s.id
       LEFT JOIN skips sk ON sk.song_id = s.id
       JOIN users u ON u.slack_id = s.added_by
       WHERE s.date = ?2 AND s.status = 'active'
       GROUP BY s.id
       ORDER BY is_skipped ASC,
              CASE WHEN s.sort_position IS NOT NULL THEN 0 ELSE 1 END ASC,
              CASE WHEN s.sort_position IS NOT NULL THEN s.sort_position ELSE 999999 END ASC,
              vote_count DESC, s.played ASC, s.created_at ASC`,
    )
    .all(userId, today) as PlaylistRow[];

  if (rows.length > 0) {
    const songIds = rows.map((r) => r.id);
    const reactionsMap = getReactionsForSongs(songIds);
    const songs: PlaylistSong[] = rows.map(
      ({ is_skipped: _, played, sort_position: _sp, ...row }, index) => ({
        ...row,
        rank: index + 1,
        played: played === 1,
        user_flagged: row.user_flagged === 1,
        user_voted: row.user_voted === 1,
        user_downvoted: row.user_downvoted === 1,
        reactions: reactionsMap.get(row.id) ?? [],
      }),
    );
    const isCustomOrder = rows.some((r) => r.sort_position !== null);
    const response: PlaylistResponse = {
      songs,
      is_fallback: false,
      fallback_date: null,
      is_custom_order: isCustomOrder,
      muted_youtube_ids: mutedYoutubeIds,
    };
    return c.json({ success: true, data: response });
  }

  // Fallback: try yesterday's history
  const yesterday = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Ho_Chi_Minh" }));
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = yesterday.toISOString().slice(0, 10);

  const historyRow = db
    .prepare("SELECT snapshot FROM history WHERE date = ?1")
    .get(yesterdayStr) as { snapshot: string } | null;

  if (historyRow) {
    const snapshot = JSON.parse(historyRow.snapshot) as PlaylistRow[];
    const fallbackSlice = snapshot.slice(0, FALLBACK_PLAYLIST_LIMIT);
    const fallbackSongIds = fallbackSlice.map((r) => r.id);
    const fallbackReactionsMap = getReactionsForSongs(fallbackSongIds);
    const songs: PlaylistSong[] = fallbackSlice.map((row, index) => ({
      ...row,
      rank: index + 1,
      played: true,
      user_flagged: false,
      user_voted: false,
      user_downvoted: false,
      reactions: fallbackReactionsMap.get(row.id) ?? [],
    }));
    const response: PlaylistResponse = {
      songs,
      is_fallback: true,
      fallback_date: yesterdayStr,
      is_custom_order: false,
      muted_youtube_ids: mutedYoutubeIds,
    };
    return c.json({ success: true, data: response });
  }

  const emptyResponse: PlaylistResponse = {
    songs: [],
    is_fallback: false,
    fallback_date: null,
    is_custom_order: false,
    muted_youtube_ids: mutedYoutubeIds,
  };
  return c.json({ success: true, data: emptyResponse });
});

// ── Mark song as played ───────────────────────────────────────────────

const markPlayedSchema = z.object({
  song_id: z.number().int().positive(),
});

app.post("/mark-played", async (c): Promise<Response> => {
  const [data, error] = await validate(markPlayedSchema, c);
  if (error) return error;

  type SongRow = { id: number; added_by: string; date: string; status: string };

  const song = db
    .prepare(`SELECT id, added_by, date, status FROM songs WHERE id = ?1`)
    .get(data.song_id) as SongRow | null;

  if (!song) {
    return c.json({ success: false, error: "Song not found" }, 404);
  }

  // Idempotent: check if already played before (via point_events)
  type PointEventRow = { count: number };
  const priorPlay = db
    .prepare(
      `SELECT COUNT(*) AS count FROM point_events WHERE ref_id = ?1 AND reason = 'song_played'`,
    )
    .get(String(data.song_id)) as PointEventRow;

  if (priorPlay.count === 0) {
    awardPoints(song.added_by, POINTS_SONG_PLAYED, "song_played", String(data.song_id));
  }

  // Mark as played and reset votes — song sinks to the bottom, stays active for re-voting
  db.prepare("UPDATE songs SET played = 1 WHERE id = ?1").run(data.song_id);
  db.prepare("DELETE FROM votes WHERE song_id = ?1").run(data.song_id);

  const ranked = getRankedSongs();
  broadcastQueueUpdated(ranked);

  // Stop current audio stream before advancing
  stopAudio();

  await checkNowPlaying();

  return c.json({ success: true });
});

const reportUnplayableSchema = z.object({
  song_id: z.number().int().positive(),
});

app.post("/report-unplayable", async (c): Promise<Response> => {
  const [data, error] = await validate(reportUnplayableSchema, c);
  if (error) return error;

  const today = todayHCM();

  type SongRow = {
    id: number;
    youtube_id: string;
    title: string;
    added_by: string;
    status: string;
  };
  const song = db
    .prepare(
      `SELECT id, youtube_id, title, added_by, status FROM songs WHERE id = ?1 AND date = ?2`,
    )
    .get(data.song_id, today) as SongRow | null;

  if (!song) {
    return c.json({ success: false, error: "Song not found" }, 404);
  }

  // Blacklist the youtube_id so it can't be re-added
  db.prepare(
    `INSERT OR IGNORE INTO blacklisted_songs (youtube_id, title, blocked_by, reason)
     VALUES (?1, ?2, ?3, 'embed_blocked')`,
  ).run(song.youtube_id, song.title, song.added_by);

  // Mark this song as blacklisted so it gets skipped
  db.prepare(`UPDATE songs SET status = 'blacklisted' WHERE id = ?1`).run(data.song_id);

  const ranked = getRankedSongs();
  broadcastQueueUpdated(ranked);

  stopAudio();

  await checkNowPlaying();

  return c.json({ success: true });
});

export { app as playlistRoutes };
