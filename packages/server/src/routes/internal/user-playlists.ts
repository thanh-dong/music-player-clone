import type {
  UserPlaylist,
  UserPlaylistImportSummary,
  UserPlaylistSong,
} from "@music-player/shared";
import {
  extractYoutubeId,
  normalizeYoutubeUrl,
  PLAYLIST_NAME_MAX_LENGTH,
} from "@music-player/shared";
import { Hono } from "hono";
import { z } from "zod";
import { addSongCore } from "../../lib/add-song.js";
import db from "../../lib/db.js";
import type { AuthEnv } from "../../lib/middleware.js";
import { authMiddleware } from "../../lib/middleware.js";
import { validateBody } from "../../lib/validate.js";
import { fetchPlaylistVideoIds, fetchVideoMetadata, previewPlaylist } from "../../lib/youtube.js";

const app = new Hono<AuthEnv>();

app.use("/*", authMiddleware);

// ── Schemas ────────────────────────────────────────────────────────────

const sessionOnlySchema = z.object({ session_id: z.string() });

const createSchema = z.object({
  session_id: z.string(),
  name: z.string().min(1).max(PLAYLIST_NAME_MAX_LENGTH),
});

const renameSchema = z.object({
  session_id: z.string(),
  playlist_id: z.number().int().positive(),
  name: z.string().min(1).max(PLAYLIST_NAME_MAX_LENGTH),
});

const setCoverSchema = z.object({
  session_id: z.string(),
  playlist_id: z.number().int().positive(),
  youtube_id: z.string().min(1),
});

const playlistIdSchema = z.object({
  session_id: z.string(),
  playlist_id: z.number().int().positive(),
});

const songsListSchema = z.object({
  session_id: z.string(),
  playlist_id: z.number().int().positive(),
});

const addSongSchema = z.object({
  session_id: z.string(),
  playlist_id: z.number().int().positive(),
  youtube_url: z.string().min(1),
});

const removeSongSchema = z.object({
  session_id: z.string(),
  playlist_id: z.number().int().positive(),
  youtube_id: z.string().min(1),
});

const removeBulkSchema = z.object({
  session_id: z.string(),
  playlist_id: z.number().int().positive(),
  youtube_ids: z.array(z.string().min(1)).min(1),
});

const queueSongSchema = z.object({
  session_id: z.string(),
  playlist_id: z.number().int().positive(),
  youtube_id: z.string().min(1),
});

const bulkQueueSchema = z.object({
  session_id: z.string(),
  playlist_id: z.number().int().positive(),
  youtube_ids: z.array(z.string().min(1)).min(1),
});

const importSchema = z.object({
  session_id: z.string(),
  playlist_id: z.number().int().positive(),
  playlist_url: z.string().url(),
});

const previewPlaylistSchema = z.object({
  session_id: z.string(),
  playlist_url: z.string().url(),
});

const containingPlaylistsSchema = z.object({
  session_id: z.string(),
  youtube_id: z.string().min(1),
});

// ── Helpers ────────────────────────────────────────────────────────────

function getPlaylist(
  playlistId: number,
  userId: string,
): { id: number; cover_song_youtube_id: string | null } | null {
  return db
    .prepare(
      `SELECT id, cover_song_youtube_id FROM user_playlists
       WHERE id = ?1 AND user_id = ?2`,
    )
    .get(playlistId, userId) as { id: number; cover_song_youtube_id: string | null } | null;
}

function buildPlaylistResponse(userId: string): UserPlaylist[] {
  const rows = db
    .prepare(
      `SELECT
         p.id,
         p.user_id,
         p.name,
         p.cover_song_youtube_id,
         p.created_at,
         p.updated_at,
         COUNT(s.id) as song_count,
         (SELECT thumbnail_url FROM user_playlist_songs
          WHERE playlist_id = p.id AND youtube_id = p.cover_song_youtube_id
          LIMIT 1) as cover_thumbnail_url
       FROM user_playlists p
       LEFT JOIN user_playlist_songs s ON s.playlist_id = p.id
       WHERE p.user_id = ?1
       GROUP BY p.id
       ORDER BY p.created_at ASC`,
    )
    .all(userId) as UserPlaylist[];
  return rows;
}

// ── CRUD Routes ────────────────────────────────────────────────────────

app.post("/list", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [, error] = validateBody(sessionOnlySchema, body, c);
  if (error) return error;
  return c.json({ success: true, data: buildPlaylistResponse(user.slack_id) });
});

app.post("/songs/containing-playlists", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(containingPlaylistsSchema, body, c);
  if (error) return error;

  const rows = db
    .prepare(
      `SELECT DISTINCT s.playlist_id
       FROM user_playlist_songs s
       JOIN user_playlists p ON p.id = s.playlist_id
       WHERE s.youtube_id = ?1 AND p.user_id = ?2`,
    )
    .all(data.youtube_id, user.slack_id) as Array<{ playlist_id: number }>;

  return c.json({ success: true, data: { playlist_ids: rows.map((r) => r.playlist_id) } });
});

app.post("/create", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(createSchema, body, c);
  if (error) return error;

  const row = db
    .prepare(
      `INSERT INTO user_playlists (user_id, name)
       VALUES (?1, ?2)
       RETURNING id, user_id, name, cover_song_youtube_id, created_at, updated_at`,
    )
    .get(user.slack_id, data.name) as UserPlaylist;

  return c.json({ success: true, data: { ...row, song_count: 0, cover_thumbnail_url: null } });
});

app.post("/rename", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(renameSchema, body, c);
  if (error) return error;

  const playlist = getPlaylist(data.playlist_id, user.slack_id);
  if (!playlist) return c.json({ success: false, error: "Playlist not found" }, 404);

  db.prepare(`UPDATE user_playlists SET name = ?1, updated_at = datetime('now') WHERE id = ?2`).run(
    data.name,
    data.playlist_id,
  );

  return c.json({ success: true, data: { id: data.playlist_id } });
});

app.post("/set-cover", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(setCoverSchema, body, c);
  if (error) return error;

  const playlist = getPlaylist(data.playlist_id, user.slack_id);
  if (!playlist) return c.json({ success: false, error: "Playlist not found" }, 404);

  const songExists = db
    .prepare(`SELECT 1 FROM user_playlist_songs WHERE playlist_id = ?1 AND youtube_id = ?2`)
    .get(data.playlist_id, data.youtube_id);
  if (!songExists) {
    return c.json({ success: false, error: "Song not in playlist" }, 404);
  }

  db.prepare(
    `UPDATE user_playlists SET cover_song_youtube_id = ?1, updated_at = datetime('now') WHERE id = ?2`,
  ).run(data.youtube_id, data.playlist_id);

  return c.json({ success: true, data: { id: data.playlist_id } });
});

app.post("/delete", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(playlistIdSchema, body, c);
  if (error) return error;

  const playlist = getPlaylist(data.playlist_id, user.slack_id);
  if (!playlist) return c.json({ success: false, error: "Playlist not found" }, 404);

  db.prepare(`DELETE FROM user_playlists WHERE id = ?1`).run(data.playlist_id);

  return c.json({ success: true, data: { id: data.playlist_id } });
});

// ── Songs Routes ───────────────────────────────────────────────────────

app.post("/songs/list", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(songsListSchema, body, c);
  if (error) return error;

  const playlist = getPlaylist(data.playlist_id, user.slack_id);
  if (!playlist) return c.json({ success: false, error: "Playlist not found" }, 404);

  const songs = db
    .prepare(
      `SELECT id, playlist_id, youtube_id, youtube_url, title, thumbnail_url, added_at
       FROM user_playlist_songs
       WHERE playlist_id = ?1
       ORDER BY added_at ASC`,
    )
    .all(data.playlist_id) as UserPlaylistSong[];

  return c.json({ success: true, data: songs });
});

app.post("/songs/add", async (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(addSongSchema, body, c);
  if (error) return error;

  const playlist = getPlaylist(data.playlist_id, user.slack_id);
  if (!playlist) return c.json({ success: false, error: "Playlist not found" }, 404);

  // normalizeYoutubeUrl strips &radio, &list, and all extra params — extracts only the v= ID
  const cleanUrl = normalizeYoutubeUrl(data.youtube_url);
  if (!cleanUrl) {
    return c.json({ success: false, error: "Invalid YouTube URL" }, 400);
  }

  const youtubeId = extractYoutubeId(cleanUrl);
  if (!youtubeId) {
    return c.json({ success: false, error: "Invalid YouTube URL" }, 400);
  }

  const existing = db
    .prepare(`SELECT 1 FROM user_playlist_songs WHERE playlist_id = ?1 AND youtube_id = ?2`)
    .get(data.playlist_id, youtubeId);
  if (existing) {
    return c.json({ success: false, error: "Song already in playlist" }, 409);
  }

  const metadata = await fetchVideoMetadata(youtubeId);
  if (!metadata) {
    return c.json({ success: false, error: "Could not fetch video metadata" }, 400);
  }

  const row = db
    .prepare(
      `INSERT INTO user_playlist_songs (playlist_id, youtube_id, youtube_url, title, thumbnail_url)
       VALUES (?1, ?2, ?3, ?4, ?5)
       RETURNING id, playlist_id, youtube_id, youtube_url, title, thumbnail_url, added_at`,
    )
    .get(
      data.playlist_id,
      youtubeId,
      cleanUrl,
      metadata.title,
      metadata.thumbnail_url ?? null,
    ) as UserPlaylistSong;

  // Auto-set cover if this is the first song in the playlist
  if (!playlist.cover_song_youtube_id) {
    db.prepare(
      `UPDATE user_playlists SET cover_song_youtube_id = ?1, updated_at = datetime('now') WHERE id = ?2`,
    ).run(youtubeId, data.playlist_id);
  }

  return c.json({ success: true, data: row });
});

app.post("/songs/remove", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(removeSongSchema, body, c);
  if (error) return error;

  const playlist = getPlaylist(data.playlist_id, user.slack_id);
  if (!playlist) return c.json({ success: false, error: "Playlist not found" }, 404);

  const song = db
    .prepare(`SELECT id FROM user_playlist_songs WHERE playlist_id = ?1 AND youtube_id = ?2`)
    .get(data.playlist_id, data.youtube_id);
  if (!song) return c.json({ success: false, error: "Song not in playlist" }, 404);

  db.transaction(() => {
    db.prepare(`DELETE FROM user_playlist_songs WHERE playlist_id = ?1 AND youtube_id = ?2`).run(
      data.playlist_id,
      data.youtube_id,
    );

    // Always update updated_at since song removal mutates the playlist
    if (playlist.cover_song_youtube_id === data.youtube_id) {
      db.prepare(
        `UPDATE user_playlists SET cover_song_youtube_id = NULL, updated_at = datetime('now') WHERE id = ?1`,
      ).run(data.playlist_id);
    } else {
      db.prepare(`UPDATE user_playlists SET updated_at = datetime('now') WHERE id = ?1`).run(
        data.playlist_id,
      );
    }
  })();

  return c.json({ success: true, data: { youtube_id: data.youtube_id } });
});

app.post("/songs/remove-bulk", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(removeBulkSchema, body, c);
  if (error) return error;

  const playlist = getPlaylist(data.playlist_id, user.slack_id);
  if (!playlist) return c.json({ success: false, error: "Playlist not found" }, 404);

  db.transaction(() => {
    const placeholders = data.youtube_ids.map(() => "?").join(", ");
    db.prepare(
      `DELETE FROM user_playlist_songs WHERE playlist_id = ?1 AND youtube_id IN (${placeholders})`,
    ).run(data.playlist_id, ...data.youtube_ids);

    const needsCoverReset =
      playlist.cover_song_youtube_id !== null &&
      data.youtube_ids.includes(playlist.cover_song_youtube_id);

    if (needsCoverReset) {
      db.prepare(
        `UPDATE user_playlists SET cover_song_youtube_id = NULL, updated_at = datetime('now') WHERE id = ?1`,
      ).run(data.playlist_id);
    } else {
      db.prepare(`UPDATE user_playlists SET updated_at = datetime('now') WHERE id = ?1`).run(
        data.playlist_id,
      );
    }
  })();

  return c.json({ success: true, data: { removed_count: data.youtube_ids.length } });
});

// ── Queue Route ────────────────────────────────────────────────────────

app.post("/songs/queue", async (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(queueSongSchema, body, c);
  if (error) return error;

  const playlist = getPlaylist(data.playlist_id, user.slack_id);
  if (!playlist) return c.json({ success: false, error: "Playlist not found" }, 404);

  const song = db
    .prepare(
      `SELECT youtube_url FROM user_playlist_songs WHERE playlist_id = ?1 AND youtube_id = ?2`,
    )
    .get(data.playlist_id, data.youtube_id) as { youtube_url: string } | null;
  if (!song) return c.json({ success: false, error: "Song not in playlist" }, 404);

  const result = await addSongCore(user.slack_id, { youtube_url: song.youtube_url });

  if (!result.success) {
    return c.json({ success: false, error: result.error }, result.status);
  }

  return c.json({ success: true, data: { song: result.song } });
});

app.post("/songs/queue-bulk", async (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(bulkQueueSchema, body, c);
  if (error) return error;

  // Admin-only: check is_admin in the database
  const userRow = db
    .prepare("SELECT is_admin FROM users WHERE slack_id = ?1")
    .get(user.slack_id) as { is_admin: number } | null;
  if (!userRow || userRow.is_admin !== 1) {
    return c.json({ success: false, error: "Admin access required" }, 403);
  }

  const playlist = getPlaylist(data.playlist_id, user.slack_id);
  if (!playlist) return c.json({ success: false, error: "Playlist not found" }, 404);

  let queuedCount = 0;
  let skippedCount = 0;
  const errors: string[] = [];

  for (const youtubeId of data.youtube_ids) {
    const song = db
      .prepare(
        `SELECT youtube_url FROM user_playlist_songs WHERE playlist_id = ?1 AND youtube_id = ?2`,
      )
      .get(data.playlist_id, youtubeId) as { youtube_url: string } | null;
    if (!song) {
      skippedCount += 1;
      continue;
    }

    const result = await addSongCore(user.slack_id, { youtube_url: song.youtube_url });
    if (result.success) {
      queuedCount += 1;
    } else {
      skippedCount += 1;
      if (result.error && !errors.includes(result.error)) {
        errors.push(result.error);
      }
    }
  }

  return c.json({
    success: true,
    data: { queued_count: queuedCount, skipped_count: skippedCount, errors },
  });
});

// ── Preview Playlist Route ──────────────────────────────────────────────

app.post("/preview-playlist", async (c) => {
  const body = c.get("body");
  const [data, error] = validateBody(previewPlaylistSchema, body, c);
  if (error) return error;

  try {
    const preview = await previewPlaylist(data.playlist_url);
    return c.json({ success: true, data: preview });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to preview playlist";
    return c.json({ success: false, error: message }, 400);
  }
});

// ── Import Route ───────────────────────────────────────────────────────

app.post("/import", async (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(importSchema, body, c);
  if (error) return error;

  const playlist = getPlaylist(data.playlist_id, user.slack_id);
  if (!playlist) return c.json({ success: false, error: "Playlist not found" }, 404);

  try {
    const { videoIds, skippedUnavailable } = await fetchPlaylistVideoIds(data.playlist_url);

    let importedCount = 0;
    let skippedDuplicateCount = 0;
    let skippedFailedCount = 0;

    for (const youtubeId of videoIds) {
      const existing = db
        .prepare(`SELECT 1 FROM user_playlist_songs WHERE playlist_id = ?1 AND youtube_id = ?2`)
        .get(data.playlist_id, youtubeId);
      if (existing) {
        skippedDuplicateCount += 1;
        continue;
      }

      const metadata = await fetchVideoMetadata(youtubeId);
      if (!metadata) {
        skippedFailedCount += 1;
        continue;
      }

      const cleanUrl = `https://www.youtube.com/watch?v=${youtubeId}`;
      db.prepare(
        `INSERT OR IGNORE INTO user_playlist_songs
           (playlist_id, youtube_id, youtube_url, title, thumbnail_url)
         VALUES (?1, ?2, ?3, ?4, ?5)`,
      ).run(data.playlist_id, youtubeId, cleanUrl, metadata.title, metadata.thumbnail_url ?? null);

      importedCount += 1;
    }

    const summary: UserPlaylistImportSummary = {
      total_candidates: videoIds.length + skippedUnavailable,
      imported_count: importedCount,
      skipped_unavailable_count: skippedUnavailable,
      skipped_duplicate_count: skippedDuplicateCount,
      skipped_failed_count: skippedFailedCount,
    };

    return c.json({ success: true, data: summary });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to import playlist";
    const status = message.includes("YOUTUBE_API_KEY") || message.includes("quota") ? 503 : 400;
    return c.json({ success: false, error: message }, status);
  }
});

export { app as userPlaylistsRoutes };
