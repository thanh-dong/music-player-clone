import { POINTS_SONG_PLAYED } from "@music-player/shared";
import { broadcastQueueUpdated, getRankedSongs } from "./broadcast.js";
import db from "./db.js";
import { isKaraokeModeActive } from "./karaoke-state.js";
import { checkNowPlaying } from "./now-playing.js";
import { awardPoints } from "./points.js";
import { getAppState, setAppState } from "./slack-notify.js";
import { todayHCM } from "./time.js";

/**
 * Called by stream-session when audio finishes playing.
 * Cleans up the finished song (reset votes, award points, clear state),
 * then triggers auto-advance to the next top-ranked song.
 */
export async function handleAudioFinished(): Promise<void> {
  const today = todayHCM();
  const nowPlayingId = getAppState("now_playing_id");

  console.log("[auto-advance] handleAudioFinished start, now_playing_id:", nowPlayingId);

  // ── Phase 1: Clean up the finished song ────────────────────────────
  try {
    type SongRow = { id: number; added_by: string; title: string };
    let song: SongRow | null = null;

    // Use the tracked now_playing_id so we sink the song that actually played
    if (nowPlayingId) {
      song = db
        .prepare(
          `SELECT id, added_by, title FROM songs
           WHERE id = ?1 AND date = ?2 AND status = 'active'`,
        )
        .get(Number.parseInt(nowPlayingId, 10), today) as SongRow | null;
    }

    // Fallback: if now_playing_id is missing or stale, find the top-ranked song
    if (!song) {
      song = db
        .prepare(
          `SELECT s.id, s.added_by, s.title
           FROM songs s
           LEFT JOIN votes v ON v.song_id = s.id
           WHERE s.date = ?1 AND s.status = 'active'
           GROUP BY s.id
           ORDER BY COUNT(DISTINCT v.user_id) DESC, s.played ASC, s.created_at ASC
           LIMIT 1`,
        )
        .get(today) as SongRow | null;
    }

    // If the song is not in today's queue (e.g. a fallback/history song),
    // skip the sink phase — just clear state and advance.
    if (!song && nowPlayingId) {
      console.log("[auto-advance] Finished song not in today's queue (fallback), skipping sink");
    }

    if (song) {
      console.log("[auto-advance] Sinking finished song:", song.id, song.title);

      // Award points (first play only, deduplicated via point_events)
      try {
        type PointEventRow = { count: number };
        const priorPlay = db
          .prepare(
            `SELECT COUNT(*) AS count FROM point_events
             WHERE ref_id = ?1 AND reason = 'song_played'`,
          )
          .get(String(song.id)) as PointEventRow;

        if (priorPlay.count === 0) {
          awardPoints(song.added_by, POINTS_SONG_PLAYED, "song_played", String(song.id));
        }
      } catch (err) {
        console.error("[auto-advance] Points award failed (non-fatal):", err);
      }

      // Mark played, reset votes + bump created_at + clear manual position — sinks song to bottom
      db.prepare("UPDATE songs SET played = 1, sort_position = NULL WHERE id = ?1").run(song.id);
      db.prepare("DELETE FROM votes WHERE song_id = ?1").run(song.id);
      db.prepare(
        "UPDATE songs SET created_at = strftime('%Y-%m-%d %H:%M:%f', 'now') WHERE id = ?1",
      ).run(song.id);
    } else {
      console.log("[auto-advance] No active song found to sink");
    }

    // Clear now_playing_id so checkNowPlaying starts with clean state.
    // Skip in karaoke mode: clearing causes resolveNowPlaying to return null
    // (brief gap before checkNowPlaying sets the new song id), showing
    // "Loading current broadcast..." to all clients during the transition.
    if (!isKaraokeModeActive()) {
      setAppState("now_playing_id", "");
    }

    // Broadcast updated queue after sink
    const ranked = getRankedSongs();
    broadcastQueueUpdated(ranked);
  } catch (err) {
    console.error("[auto-advance] Cleanup phase failed:", err);
    // Still clear stale state so advance can proceed
    try {
      setAppState("now_playing_id", "");
    } catch (_) {
      /* best effort */
    }
  }

  // ── Phase 2: Advance to the next song ──────────────────────────────
  try {
    await checkNowPlaying(undefined, {
      isAutoAdvance: true,
      previousNowPlayingId: nowPlayingId || undefined,
    });
  } catch (err) {
    console.error("[auto-advance] checkNowPlaying failed:", err);
  }
}
