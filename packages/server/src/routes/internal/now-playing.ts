import type { NowPlaying, PublicUpNext } from "@music-player/shared";
import { Hono } from "hono";
import db from "../../lib/db.js";
import { isKaraokeModeActive } from "../../lib/karaoke-state.js";
import type { AdminEnv } from "../../lib/middleware.js";
import { authMiddleware } from "../../lib/middleware.js";
import { getAppState } from "../../lib/slack-notify.js";
import {
  getCurrentStreamInfo,
  getPausedStreamInfo,
  isAudioProcessing,
} from "../../lib/stream-session.js";
import { todayHCM } from "../../lib/time.js";
import {
  getPendingYoutubeId,
  getVideoReadyPayload,
  isVideoSessionActive,
} from "../../lib/video-streaming.js";

const app = new Hono<AdminEnv>();

function resolveNowPlaying(): NowPlaying | null {
  const karaokeActive = isKaraokeModeActive();
  const karaokeVideoPayload = karaokeActive ? getVideoReadyPayload() : null;
  const karaokeVideoReady = karaokeVideoPayload !== null;
  const streamInfo = getCurrentStreamInfo();
  const pausedInfo = getPausedStreamInfo();
  const activeYoutubeId = streamInfo?.youtubeId ?? pausedInfo?.youtubeId ?? null;

  const processingSongId = isAudioProcessing()
    ? Number.parseInt(getAppState("now_playing_id") ?? "", 10)
    : null;

  type NowPlayingRow = {
    id: number;
    youtube_id: string;
    title: string;
    thumbnail_url: string | null;
    added_by_name: string;
    vote_count: number;
    duration_seconds: number | null;
  };

  const byYoutubeQuery = `
    SELECT
      s.id, s.youtube_id, s.title, s.thumbnail_url,
      COALESCE(u.alias_name, u.display_name) AS added_by_name,
      COUNT(DISTINCT v.user_id) AS vote_count,
      s.duration_seconds
    FROM songs s
    LEFT JOIN votes v ON v.song_id = s.id
    JOIN users u ON u.slack_id = s.added_by
    WHERE s.youtube_id = ?1
    GROUP BY s.id
    ORDER BY s.created_at DESC
    LIMIT 1`;

  const row = activeYoutubeId
    ? (db.prepare(byYoutubeQuery).get(activeYoutubeId) as NowPlayingRow | null)
    : null;

  if (row) {
    const startedAtMs = streamInfo?.youtubeId === row.youtube_id ? streamInfo.startedAt : null;
    const pausedAtSeconds =
      pausedInfo?.youtubeId === row.youtube_id ? pausedInfo.pausedAtSeconds : null;
    const isReady =
      streamInfo?.youtubeId === row.youtube_id &&
      streamInfo.startedAt !== null &&
      streamInfo.startedAt > 0;
    const isPaused = pausedInfo?.youtubeId === row.youtube_id;
    const nowPlaying: NowPlaying = {
      id: row.id,
      youtube_id: row.youtube_id,
      title: row.title,
      thumbnail_url: row.thumbnail_url,
      added_by_name: row.added_by_name,
      vote_count: row.vote_count,
      duration_seconds: row.duration_seconds,
      started_at_ms: startedAtMs,
      audio_stream_id: streamInfo?.youtubeId === row.youtube_id ? streamInfo.streamId : null,
      audio_format: streamInfo?.youtubeId === row.youtube_id ? streamInfo.format : null,
      audio_mime_type: streamInfo?.youtubeId === row.youtube_id ? streamInfo.mimeType : null,
      paused_at_seconds: pausedAtSeconds,
      stream_state: isPaused ? "paused" : isReady ? "ready" : "processing",
      server_now_ms: Date.now(),
      karaoke_active: karaokeActive,
      karaoke_video_ready: karaokeVideoReady,
      karaoke_video_started_at_ms: karaokeVideoPayload?.startedAt ?? null,
      karaoke_video_session_id: karaokeVideoPayload?.sessionId ?? null,
    };
    return nowPlaying;
  }

  const byIdQuery = `
    SELECT
      s.id, s.youtube_id, s.title, s.thumbnail_url,
      COALESCE(u.alias_name, u.display_name) AS added_by_name,
      COUNT(DISTINCT v.user_id) AS vote_count,
      s.duration_seconds
    FROM songs s
    LEFT JOIN votes v ON v.song_id = s.id
    JOIN users u ON u.slack_id = s.added_by
    WHERE s.id = ?1
    GROUP BY s.id
    LIMIT 1`;

  if (processingSongId && Number.isFinite(processingSongId) && processingSongId > 0) {
    const processingRow = db.prepare(byIdQuery).get(processingSongId) as NowPlayingRow | null;

    if (processingRow) {
      return {
        id: processingRow.id,
        youtube_id: processingRow.youtube_id,
        title: processingRow.title,
        thumbnail_url: processingRow.thumbnail_url,
        added_by_name: processingRow.added_by_name,
        vote_count: processingRow.vote_count,
        duration_seconds: processingRow.duration_seconds,
        started_at_ms: null,
        audio_stream_id: null,
        audio_format: null,
        audio_mime_type: null,
        paused_at_seconds: null,
        stream_state: "processing",
        karaoke_active: karaokeActive,
        karaoke_video_ready: karaokeVideoReady,
        karaoke_video_started_at_ms: karaokeVideoPayload?.startedAt ?? null,
        karaoke_video_session_id: karaokeVideoPayload?.sessionId ?? null,
      };
    }
  }

  // Karaoke fallback: audio is off but now_playing_id tracks the current song.
  // Return the song if the pipeline is active OR if yt-dlp is still downloading (pending).
  // On startup/idle both flags are false, so stale DB data is correctly suppressed.
  if (isKaraokeModeActive() && (isVideoSessionActive() || getPendingYoutubeId() !== null)) {
    const karaokeIdStr = getAppState("now_playing_id");
    const karaokeId = karaokeIdStr ? Number.parseInt(karaokeIdStr, 10) : null;
    if (karaokeId && Number.isFinite(karaokeId) && karaokeId > 0) {
      const karaokeRow = db.prepare(byIdQuery).get(karaokeId) as NowPlayingRow | null;
      if (karaokeRow) {
        return {
          id: karaokeRow.id,
          youtube_id: karaokeRow.youtube_id,
          title: karaokeRow.title,
          thumbnail_url: karaokeRow.thumbnail_url,
          added_by_name: karaokeRow.added_by_name,
          vote_count: karaokeRow.vote_count,
          duration_seconds: karaokeRow.duration_seconds,
          started_at_ms: null,
          audio_stream_id: null,
          audio_format: null,
          audio_mime_type: null,
          paused_at_seconds: null,
          stream_state: "processing",
          karaoke_active: true,
          karaoke_video_ready: karaokeVideoReady,
          karaoke_video_started_at_ms: karaokeVideoPayload?.startedAt ?? null,
          karaoke_video_session_id: karaokeVideoPayload?.sessionId ?? null,
        };
      }
    }
  }

  return null;
}

function resolvePublicUpNext(currentSongId: number | null): PublicUpNext | null {
  const today = todayHCM();

  type UpNextRow = {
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
      `SELECT
         s.id,
         s.youtube_id,
         s.title,
         s.thumbnail_url,
         COALESCE(u.alias_name, u.display_name) AS added_by_name,
         COALESCE(SUM(v.vote_type), 0) AS vote_count,
         s.duration_seconds,
         CASE WHEN sk.song_id IS NOT NULL THEN 1 ELSE 0 END AS is_skipped
       FROM songs s
       LEFT JOIN votes v ON v.song_id = s.id
       LEFT JOIN skips sk ON sk.song_id = s.id
       JOIN users u ON u.slack_id = s.added_by
       WHERE s.date = ?1
         AND s.status = 'active'
         AND (?2 IS NULL OR s.id != ?2)
       GROUP BY s.id
       ORDER BY is_skipped ASC,
                CASE WHEN s.sort_position IS NOT NULL THEN 0 ELSE 1 END ASC,
                CASE WHEN s.sort_position IS NOT NULL THEN s.sort_position ELSE 999999 END ASC,
                vote_count DESC,
                s.played ASC,
                s.created_at ASC
       LIMIT 1`,
    )
    .get(today, currentSongId) as UpNextRow | null;

  // If no other song found and there is a current song, fall back to
  // the current song itself — it will loop back around (single-song queue).
  if (!row && currentSongId !== null) {
    const loopRow = db
      .prepare(
        `SELECT
           s.id,
           s.youtube_id,
           s.title,
           s.thumbnail_url,
           COALESCE(u.alias_name, u.display_name) AS added_by_name,
           COALESCE(SUM(v.vote_type), 0) AS vote_count,
           s.duration_seconds
         FROM songs s
         LEFT JOIN votes v ON v.song_id = s.id
         JOIN users u ON u.slack_id = s.added_by
         WHERE s.id = ?1
           AND s.status = 'active'
         GROUP BY s.id`,
      )
      .get(currentSongId) as UpNextRow | null;

    if (!loopRow) return null;

    return {
      id: loopRow.id,
      youtube_id: loopRow.youtube_id,
      title: loopRow.title,
      thumbnail_url: loopRow.thumbnail_url,
      added_by_name: loopRow.added_by_name,
      vote_count: loopRow.vote_count,
      duration_seconds: loopRow.duration_seconds,
    };
  }

  if (!row) return null;

  return {
    id: row.id,
    youtube_id: row.youtube_id,
    title: row.title,
    thumbnail_url: row.thumbnail_url,
    added_by_name: row.added_by_name,
    vote_count: row.vote_count,
    duration_seconds: row.duration_seconds,
  };
}

export function getNowPlayingId(): number | null {
  const streamInfo = getCurrentStreamInfo();
  const pausedInfo = getPausedStreamInfo();
  const activeYoutubeId = streamInfo?.youtubeId ?? pausedInfo?.youtubeId ?? null;

  if (activeYoutubeId) {
    const row = db
      .prepare(`SELECT id FROM songs WHERE youtube_id = ?1 ORDER BY created_at DESC LIMIT 1`)
      .get(activeYoutubeId) as { id: number } | null;
    if (row) return row.id;
  }

  const processingIdStr = getAppState("now_playing_id");
  if (processingIdStr) {
    const id = Number.parseInt(processingIdStr, 10);
    if (Number.isFinite(id) && id > 0) return id;
  }

  return null;
}

app.use("/now-playing", authMiddleware);

app.post("/now-playing", (c) => {
  return c.json({ success: true, data: resolveNowPlaying() });
});

app.post("/now-playing-public", (c) => {
  return c.json({ success: true, data: resolveNowPlaying() });
});

app.post("/up-next-public", (c) => {
  const nowPlaying = resolveNowPlaying();
  return c.json({
    success: true,
    data: resolvePublicUpNext(nowPlaying?.id ?? null),
  });
});

export { app as nowPlayingRoutes };
