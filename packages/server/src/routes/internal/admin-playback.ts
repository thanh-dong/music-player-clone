import type { NowPlaying, RankedSong } from "@music-player/shared";
import { Hono } from "hono";
import { z } from "zod";
import { isPlaybackBlocked } from "../../lib/binary-manager.js";
import {
  broadcastAudioFinished,
  broadcastAudioPaused,
  broadcastAudioSeeked,
  broadcastNowPlayingChanged,
  broadcastQueueUpdated,
  broadcastVoiceAnnouncement,
  getRankedSongs,
} from "../../lib/broadcast.js";
import db from "../../lib/db.js";
import { isKaraokeModeActive } from "../../lib/karaoke-state.js";
import type { AdminEnv } from "../../lib/middleware.js";
import {
  isWithinSchedule,
  setOutsideScheduleAutoPlayEnabled,
} from "../../lib/playback-schedule.js";
import { getAppState, setAppState } from "../../lib/slack-notify.js";
import {
  getActiveSourceUrl,
  getCurrentStreamInfo,
  getPausedStreamInfo,
  isAudioProcessing,
  pauseAudio,
  playAudio,
  resumeAudio,
  seekAudio,
  stopAudio,
} from "../../lib/stream-session.js";
import { validateBody } from "../../lib/validate.js";
import { getPendingYoutubeId, onSongChanged, stopVideoSession } from "../../lib/video-streaming.js";
import { prepareAnnouncement, resetAnnouncementSkipTimer } from "../../lib/voice-bot.js";

const app = new Hono<AdminEnv>();

// ── Admin: Play specific song ────────────────────────────────────────

const playSongSchema = z.object({
  session_id: z.string(),
  song_id: z.number().int().positive(),
  force_replay: z.boolean().optional().default(false),
  force_outside_schedule: z.boolean().optional().default(false),
  source_url: z.string().optional(),
});

app.post("/playlist/play-song", (c): Response => {
  if (isPlaybackBlocked()) {
    return c.json({ success: false, error: "Playback blocked: binary update in progress" }, 409);
  }

  const body = c.get("body");
  const [data, error] = validateBody(playSongSchema, body, c);
  if (error) return error;

  if (!isWithinSchedule() && !data.force_outside_schedule) {
    return c.json(
      {
        success: false,
        error: "Outside scheduled playback window",
        outside_schedule: true,
      },
      409,
    );
  }

  type NowPlayingRow = {
    id: number;
    youtube_id: string;
    title: string;
    thumbnail_url: string | null;
    added_by_name: string;
    vote_count: number;
    duration_seconds: number | null;
  };

  const row = db
    .prepare(
      `SELECT s.id, s.youtube_id, s.title, s.thumbnail_url,
              COALESCE(u.alias_name, u.display_name) AS added_by_name,
              COUNT(v.user_id) AS vote_count,
              s.duration_seconds
       FROM songs s
       LEFT JOIN votes v ON v.song_id = s.id
       JOIN users u ON u.slack_id = s.added_by
       WHERE s.id = ?1 AND s.status IN ('active', 'played')
       GROUP BY s.id`,
    )
    .get(data.song_id) as NowPlayingRow | null;

  if (!row) {
    return c.json({ success: false, error: "Song not found" }, 404);
  }

  const streamInfo = getCurrentStreamInfo();
  const currentNowPlayingId = getAppState("now_playing_id");
  const isSameSongCurrentlyStreaming = streamInfo?.youtubeId === row.youtube_id;
  const isSameSongMarkedNowPlaying = currentNowPlayingId === String(row.id);

  if ((isSameSongCurrentlyStreaming || isSameSongMarkedNowPlaying) && isAudioProcessing()) {
    return c.json(
      {
        success: false,
        error:
          "A song is currently processing. Please wait for it to go live before restarting it.",
      },
      409,
    );
  }

  if (isSameSongCurrentlyStreaming && !data.force_replay) {
    return c.json(
      {
        success: false,
        error: "Song is already playing. Confirm replay to restart it.",
      },
      409,
    );
  }

  const nowPlaying: NowPlaying = {
    id: row.id,
    youtube_id: row.youtube_id,
    title: row.title,
    thumbnail_url: row.thumbnail_url,
    added_by_name: row.added_by_name,
    vote_count: row.vote_count,
    duration_seconds: row.duration_seconds,
    started_at_ms: null,
    stream_state: "processing",
  };

  // Clear votes for the previously playing song but don't mark as played —
  // only auto-advance (song finished naturally) sets played = 1.
  const previousNowPlayingId = getAppState("now_playing_id");
  if (previousNowPlayingId && previousNowPlayingId !== String(row.id)) {
    const prevId = Number.parseInt(previousNowPlayingId, 10);
    if (!Number.isNaN(prevId)) {
      db.prepare("DELETE FROM votes WHERE song_id = ?1").run(prevId);
      broadcastQueueUpdated(getRankedSongs());
    }
  }

  // Reuse the active session's source URL on replay to avoid re-extracting
  const replaySourceUrl = isSameSongCurrentlyStreaming
    ? (data.source_url ?? getActiveSourceUrl())
    : data.source_url;

  // Manual switch/replay should behave like a hard transition on clients:
  // force immediate buffer reset before the next AUDIO_READY arrives.
  // Without this, some clients keep stale scheduled audio briefly,
  // causing noisy overlays/pops on manual song changes.
  broadcastAudioFinished();
  stopAudio();
  setAppState("now_playing_id", String(row.id));
  setOutsideScheduleAutoPlayEnabled(data.force_outside_schedule === true);
  broadcastNowPlayingChanged(nowPlaying as unknown as RankedSong);

  // Voice bot announcement — fire and forget, don't block playback
  // Reset skip timer so the new song's announcement is not throttled
  // when switching songs while a previous announcement was still playing.
  resetAnnouncementSkipTimer();
  void prepareAnnouncement(nowPlaying.title, nowPlaying.added_by_name, nowPlaying.id)
    .then((announcement) => {
      if (announcement) {
        console.log("[play-song] Broadcasting voice announcement");
        broadcastVoiceAnnouncement(announcement);
      }
    })
    .catch((err) => {
      console.error("[play-song] Voice announcement failed (non-fatal):", err);
    });

  // In karaoke mode, skip audio — video pipeline handles playback via onSongChanged
  if (!isKaraokeModeActive()) {
    void playAudio(
      nowPlaying.youtube_id,
      nowPlaying.title,
      nowPlaying.thumbnail_url,
      nowPlaying.duration_seconds,
      replaySourceUrl ?? undefined,
    );
  }

  // If karaoke is active, switch the video pipeline to the new song.
  // Skip if this song is already the pending/active pipeline to avoid duplicate yt-dlp processes.
  if (isKaraokeModeActive() && getPendingYoutubeId() !== nowPlaying.youtube_id) {
    void onSongChanged(nowPlaying.youtube_id);
  }

  return c.json({ success: true, data: nowPlaying });
});

const pauseResumeSchema = z.object({
  session_id: z.string().uuid(),
});

const seekSchema = z.object({
  session_id: z.string().uuid(),
  seek_seconds: z.number().min(0, "seek_seconds must be >= 0"),
});

app.post("/playlist/pause", (c): Response => {
  const body = c.get("body");
  const [, error] = validateBody(pauseResumeSchema, body, c);
  if (error) return error;

  const paused = pauseAudio();
  if (!paused) {
    return c.json({ success: false, error: "No active stream to pause" }, 409);
  }

  broadcastAudioPaused(paused.youtubeId, paused.pausedAtSeconds);
  return c.json({ success: true, data: paused });
});

app.post("/playlist/resume", async (c): Promise<Response> => {
  if (isPlaybackBlocked()) {
    return c.json({ success: false, error: "Playback blocked: binary update in progress" }, 409);
  }

  const body = c.get("body");
  const [, error] = validateBody(pauseResumeSchema, body, c);
  if (error) return error;

  const resumed = await resumeAudio();
  if (!resumed) {
    return c.json({ success: false, error: "No paused stream to resume" }, 409);
  }

  return c.json({ success: true, data: resumed });
});

app.post("/playlist/seek", async (c): Promise<Response> => {
  const body = c.get("body");
  const [data, error] = validateBody(seekSchema, body, c);
  if (error) return error;

  if (isAudioProcessing()) {
    return c.json({ success: false, error: "Cannot seek while audio is processing" }, 409);
  }

  const streamInfo = getCurrentStreamInfo();
  const pausedInfo = getPausedStreamInfo();
  const durationSeconds = streamInfo?.durationSeconds ?? pausedInfo?.durationSeconds ?? null;

  if (durationSeconds !== null && data.seek_seconds > durationSeconds) {
    return c.json(
      {
        success: false,
        error: `seek_seconds must be between 0 and ${durationSeconds}`,
      },
      400,
    );
  }

  const seeked = await seekAudio(data.seek_seconds);
  if (!seeked) {
    return c.json({ success: false, error: "Seek request superseded or no active stream" }, 409);
  }

  broadcastAudioSeeked(seeked);

  return c.json({ success: true, data: seeked });
});

app.post("/playlist/stop", (c): Response => {
  const body = c.get("body");
  const [, error] = validateBody(pauseResumeSchema, body, c);
  if (error) return error;

  stopAudio();
  if (isKaraokeModeActive()) {
    // Stop the video pipeline but keep karaoke mode — only the toggle changes mode
    stopVideoSession();
  }
  setAppState("now_playing_id", "");
  setOutsideScheduleAutoPlayEnabled(false);
  broadcastAudioFinished();
  broadcastNowPlayingChanged(null);

  return c.json({ success: true });
});

export { app as adminPlaybackRoutes };
