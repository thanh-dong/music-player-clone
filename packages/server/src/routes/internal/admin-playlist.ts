import type { PlaylistImportResult } from "@music-player/shared";
import { Hono } from "hono";
import { z } from "zod";
import { addSongCore } from "../../lib/add-song.js";
import {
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
import { fetchPlaylistVideoIds } from "../../lib/youtube.js";
import { adminPlaybackRoutes } from "./admin-playback.js";

const app = new Hono<AdminEnv>();

app.route("/", adminPlaybackRoutes);

// ── Admin: Remove song from queue ────────────────────────────────────

const removeSongSchema = z.object({
  session_id: z.string(),
  song_id: z.number().int().positive(),
});

app.post("/playlist/remove-song", (c): Response => {
  const body = c.get("body");
  const [data, error] = validateBody(removeSongSchema, body, c);
  if (error) return error;

  const today = todayHCM();

  const row = db
    .prepare(`SELECT id, youtube_id FROM songs WHERE id = ?1 AND date = ?2 AND status = 'active'`)
    .get(data.song_id, today) as { id: number; youtube_id: string } | null;

  if (!row) {
    return c.json({ success: false, error: "Song not found in today's active queue" }, 404);
  }

  db.prepare(`UPDATE songs SET status = 'removed' WHERE id = ?1`).run(data.song_id);

  // If the removed song is currently playing, stop it and advance to next
  const nowPlayingId = getAppState("now_playing_id");
  if (nowPlayingId === String(data.song_id)) {
    stopAudio();
    setAppState("now_playing_id", "");
    void checkNowPlaying(postToMusic, { isAutoAdvance: true });
  }

  broadcastSongRemoved(String(data.song_id), "admin_removed");
  broadcastQueueUpdated(getRankedSongs());

  return c.json({ success: true });
});

// ── Admin: Reorder queue ──────────────────────────────────────────────

const reorderQueueSchema = z.object({
  session_id: z.string(),
  song_ids: z.array(z.number().int().positive()),
});

app.post("/playlist/reorder", (c): Response => {
  const body = c.get("body");
  const [data, error] = validateBody(reorderQueueSchema, body, c);
  if (error) return error;

  const today = todayHCM();

  // Validate all song IDs belong to today's active songs
  const activeSongs = db
    .prepare(`SELECT id FROM songs WHERE date = ?1 AND status = 'active'`)
    .all(today) as Array<{ id: number }>;
  const activeIds = new Set(activeSongs.map((s) => s.id));

  // Check for duplicate song IDs
  const uniqueIds = new Set(data.song_ids);
  if (uniqueIds.size !== data.song_ids.length) {
    return c.json({ success: false, error: "Duplicate song IDs in request" }, 400);
  }

  for (const id of data.song_ids) {
    if (!activeIds.has(id)) {
      return c.json({ success: false, error: `Song ${id} not in today's active queue` }, 400);
    }
  }

  // Set sort_position for each song in a transaction
  const clearStmt = db.prepare(
    `UPDATE songs SET sort_position = NULL WHERE date = ?1 AND status = 'active'`,
  );
  const updateStmt = db.prepare(`UPDATE songs SET sort_position = ?1 WHERE id = ?2 AND date = ?3`);
  db.transaction(() => {
    clearStmt.run(today);
    for (let i = 0; i < data.song_ids.length; i++) {
      updateStmt.run(i + 1, data.song_ids[i], today);
    }
  })();

  // Broadcast to clients + notify prefetch (skips if next candidate unchanged)
  broadcastQueueUpdated(getRankedSongs());

  return c.json({ success: true });
});

// ── Admin: Import playlist ───────────────────────────────────────────

const importPlaylistSchema = z.object({
  session_id: z.string().uuid(),
  playlist_url: z.string().url("Invalid YouTube playlist URL"),
});

app.post("/songs/import-playlist", async (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(importPlaylistSchema, body, c);
  if (error) return error;

  try {
    const { videoIds, skippedUnavailable } = await fetchPlaylistVideoIds(data.playlist_url);

    let importedCount = 0;
    let skippedExistingCount = 0;
    let skippedFailedCount = 0;

    for (const youtubeId of videoIds) {
      const result = await addSongCore(user.slack_id, {
        youtube_url: `https://www.youtube.com/watch?v=${youtubeId}`,
      });

      if (result.success) {
        importedCount += 1;
        continue;
      }

      if (result.status === 409) {
        skippedExistingCount += 1;
      } else {
        skippedFailedCount += 1;
      }
    }

    const response: PlaylistImportResult = {
      total_candidates: videoIds.length + skippedUnavailable,
      imported_count: importedCount,
      skipped_unavailable_count: skippedUnavailable,
      skipped_existing_count: skippedExistingCount,
      skipped_failed_count: skippedFailedCount,
    };

    return c.json({ success: true, data: response });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to import playlist";
    const status = message.includes("YOUTUBE_API_KEY") || message.includes("quota") ? 503 : 400;
    return c.json({ success: false, error: message }, status);
  }
});

export { app as adminPlaylistRoutes };
