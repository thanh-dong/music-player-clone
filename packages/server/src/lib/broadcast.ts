import type {
  AudioSeekedPayload,
  AudioStreamInfo,
  BinaryUpdateProgress,
  FeatureRequest,
  FeatureRequestStatus,
  LeaderboardEntry,
  RankedSong,
  Song,
  VideoReadyPayload,
  VoiceAnnouncement,
  VoiceBotStatus,
} from "@music-player/shared";
import {
  LEADERBOARD_BROADCAST_DEBOUNCE_MS,
  LEADERBOARD_TOP_N,
  SocketEvent,
} from "@music-player/shared";
import db, { getActiveDb, getDbName, isDemoContext, runWithDb } from "./db.js";
import { io } from "./io.js";
import { todayHCM } from "./time.js";

export function getRankedSongs(): RankedSong[] {
  const today = todayHCM();
  const activeDb = getActiveDb();
  console.log("[getRankedSongs] activeDB:", getDbName(activeDb), "today:", today);
  type Row = Omit<RankedSong, "rank">;
  const rows = db
    .prepare(
      `SELECT s.id, s.youtube_id, s.title, s.thumbnail_url, s.added_by, s.date, s.status, s.created_at,
            COALESCE(SUM(v.vote_type), 0) AS vote_count, s.played, s.sort_position
     FROM songs s
     LEFT JOIN votes v ON v.song_id = s.id
     WHERE s.date = ?1 AND s.status = 'active'
     GROUP BY s.id
     ORDER BY CASE WHEN s.sort_position IS NOT NULL THEN 0 ELSE 1 END ASC,
              CASE WHEN s.sort_position IS NOT NULL THEN s.sort_position ELSE 999999 END ASC,
              vote_count DESC, s.played ASC, s.created_at ASC`,
    )
    .all(today) as Row[];

  console.log("[getRankedSongs] rows:", rows.length);
  return rows.map((row, index) => ({ ...row, rank: index + 1 }));
}

export function broadcastQueueUpdated(songs: RankedSong[]): void {
  void import("./stream-session.js")
    .then(({ handleQueueOrderChanged }) => {
      handleQueueOrderChanged(songs);
    })
    .catch((error) => {
      console.error("[broadcastQueueUpdated] Failed to notify prefetch updater:", error);
    });

  void import("./video-prefetch.js")
    .then(({ handleVideoQueueOrderChanged }) => {
      handleVideoQueueOrderChanged(songs);
    })
    .catch((error) => {
      console.error("[broadcastQueueUpdated] Failed to notify video prefetch:", error);
    });

  broadcastQueueToClients(songs);
}

/**
 * Broadcast queue update to clients only — does NOT trigger prefetch or auto-advance.
 * Use this for admin reorder where we only want UI updates, not audio pipeline changes.
 */
export function broadcastQueueToClients(songs: RankedSong[]): void {
  const isDemo = isDemoContext();
  if (isDemo) {
    io.to("demo").emit(SocketEvent.QUEUE_UPDATED, songs);
  } else {
    io.emit(SocketEvent.QUEUE_UPDATED, songs);
  }
}

export function broadcastSongAdded(song: Song): void {
  if (isDemoContext()) {
    io.to("demo").emit(SocketEvent.SONG_ADDED, song);
  } else {
    io.emit(SocketEvent.SONG_ADDED, song);
  }
}

export function broadcastSongRemoved(songId: string, reason: string): void {
  if (isDemoContext()) {
    io.to("demo").emit(SocketEvent.SONG_REMOVED, { songId, reason });
  } else {
    io.emit(SocketEvent.SONG_REMOVED, { songId, reason });
  }
}

export function broadcastQueueReset(date: string): void {
  if (isDemoContext()) {
    io.to("demo").emit(SocketEvent.QUEUE_RESET, { date });
  } else {
    io.emit(SocketEvent.QUEUE_RESET, { date });
  }
}

export function broadcastNowPlayingChanged(song: RankedSong | null): void {
  if (isDemoContext()) {
    io.to("demo").emit(SocketEvent.NOWPLAYING_CHANGED, song);
  } else {
    io.emit(SocketEvent.NOWPLAYING_CHANGED, song);
  }
}

export function getWeeklyLeaderboard(): LeaderboardEntry[] {
  const today = todayHCM();

  type Row = Omit<LeaderboardEntry, "rank">;
  const rows = db
    .prepare(
      `SELECT
         u.slack_id, COALESCE(u.alias_name, u.display_name) AS display_name, u.avatar_url, u.streak_days,
         COALESCE(SUM(pe.delta), 0) AS points
       FROM point_events pe
       JOIN users u ON u.slack_id = pe.user_id
       WHERE pe.created_at >= date(?1, 'weekday 1', '-7 days')
         AND pe.delta > 0
       GROUP BY pe.user_id
       ORDER BY points DESC
       LIMIT ?2`,
    )
    .all(today, LEADERBOARD_TOP_N) as Row[];

  return rows.map((row, index) => ({ ...row, rank: index + 1 }));
}

export function broadcastLeaderboardUpdated(entries: LeaderboardEntry[]): void {
  if (isDemoContext()) {
    io.to("demo").emit(SocketEvent.LEADERBOARD_UPDATED, entries);
  } else {
    io.emit(SocketEvent.LEADERBOARD_UPDATED, entries);
  }
}

let prodLeaderboardTimer: ReturnType<typeof setTimeout> | null = null;
let demoLeaderboardTimer: ReturnType<typeof setTimeout> | null = null;

export function scheduleDebouncedLeaderboardBroadcast(): void {
  if (isDemoContext()) {
    const demoDb = getActiveDb();
    if (demoLeaderboardTimer) clearTimeout(demoLeaderboardTimer);
    demoLeaderboardTimer = setTimeout(() => {
      demoLeaderboardTimer = null;
      runWithDb(demoDb, () => {
        const entries = getWeeklyLeaderboard();
        broadcastLeaderboardUpdated(entries);
      });
    }, LEADERBOARD_BROADCAST_DEBOUNCE_MS);
  } else {
    if (prodLeaderboardTimer) clearTimeout(prodLeaderboardTimer);
    prodLeaderboardTimer = setTimeout(() => {
      prodLeaderboardTimer = null;
      const entries = getWeeklyLeaderboard();
      broadcastLeaderboardUpdated(entries);
    }, LEADERBOARD_BROADCAST_DEBOUNCE_MS);
  }
}

export function broadcastAudioReady(info: AudioStreamInfo): void {
  io.emit(SocketEvent.AUDIO_READY, { ...info, serverNow: Date.now() });
}

export function broadcastAudioPaused(youtubeId: string, pausedAtSeconds: number): void {
  io.emit(SocketEvent.AUDIO_PAUSED, { youtubeId, pausedAtSeconds });
}

export function broadcastAudioSeeked(payload: AudioSeekedPayload): void {
  io.emit(SocketEvent.AUDIO_SEEKED, { ...payload, serverNow: Date.now() });
}

export function broadcastAudioFinished(): void {
  io.emit(SocketEvent.AUDIO_FINISHED);
}

export function broadcastAudioError(message: string): void {
  io.emit(SocketEvent.AUDIO_ERROR, { message });
}

export function broadcastFlaggedUpdated(): void {
  if (isDemoContext()) {
    io.to("demo").emit(SocketEvent.FLAGGED_UPDATED);
  } else {
    io.emit(SocketEvent.FLAGGED_UPDATED);
  }
}

export function broadcastBlacklistUpdated(): void {
  if (isDemoContext()) {
    io.to("demo").emit(SocketEvent.BLACKLIST_UPDATED);
  } else {
    io.emit(SocketEvent.BLACKLIST_UPDATED);
  }
}

export function broadcastUsersUpdated(): void {
  if (isDemoContext()) {
    io.to("demo").emit(SocketEvent.USERS_UPDATED);
  } else {
    io.emit(SocketEvent.USERS_UPDATED);
  }
}

export function broadcastBinaryUpdateProgress(payload: BinaryUpdateProgress): void {
  io.emit(SocketEvent.BINARY_UPDATE_PROGRESS, payload);
}

export function broadcastCookiesExpired(): void {
  io.emit(SocketEvent.COOKIES_EXPIRED);
}

export function getFeatureRequests(userId: string): FeatureRequest[] {
  type Row = {
    id: number;
    title: string;
    description: string;
    submitted_by: string;
    submitter_name: string;
    submitter_avatar: string | null;
    status: string;
    vote_count: number;
    user_voted: number;
    created_at: string;
    updated_at: string;
  };

  const rows = db
    .prepare(
      `SELECT
         fr.id, fr.title, fr.description, fr.submitted_by,
         COALESCE(u.alias_name, u.display_name) AS submitter_name, u.avatar_url AS submitter_avatar,
         fr.status,
         COUNT(DISTINCT frv.user_id) AS vote_count,
         MAX(CASE WHEN frv.user_id = ?1 THEN 1 ELSE 0 END) AS user_voted,
         fr.created_at, fr.updated_at
       FROM feature_requests fr
       LEFT JOIN users u ON u.slack_id = fr.submitted_by
       LEFT JOIN feature_request_votes frv ON frv.request_id = fr.id
       GROUP BY fr.id
       ORDER BY vote_count DESC, fr.created_at DESC`,
    )
    .all(userId) as Row[];

  return rows.map((row) => ({
    ...row,
    submitter_name: row.submitter_name ?? row.submitted_by,
    status: row.status as FeatureRequestStatus,
    vote_count: row.vote_count,
    user_voted: row.user_voted === 1,
    is_own: row.submitted_by === userId,
  }));
}

export function broadcastFeatureRequestsUpdated(requests: FeatureRequest[]): void {
  if (isDemoContext()) {
    io.to("demo").emit(SocketEvent.FEATURE_REQUESTS_UPDATED, requests);
  } else {
    io.emit(SocketEvent.FEATURE_REQUESTS_UPDATED, requests);
  }
}

// ── Voice bot broadcasts ─────────────────────────────────────────────

export function broadcastVoiceAnnouncement(announcement: VoiceAnnouncement): void {
  if (isDemoContext()) {
    io.to("demo").emit(SocketEvent.VOICE_ANNOUNCEMENT, announcement);
  } else {
    io.emit(SocketEvent.VOICE_ANNOUNCEMENT, announcement);
  }
}

export function broadcastVoiceBotStatus(enabled: boolean): void {
  if (isDemoContext()) {
    io.to("demo").emit(SocketEvent.VOICE_BOT_STATUS, { enabled } as VoiceBotStatus);
  } else {
    io.emit(SocketEvent.VOICE_BOT_STATUS, { enabled } as VoiceBotStatus);
  }
}

export function broadcastVoiceBotVolume(volume: number): void {
  if (isDemoContext()) {
    io.to("demo").emit(SocketEvent.VOICE_BOT_VOLUME, { volume });
  } else {
    io.emit(SocketEvent.VOICE_BOT_VOLUME, { volume });
  }
}

export function broadcastVoiceBotDisabled(): void {
  if (isDemoContext()) {
    io.to("demo").emit(SocketEvent.VOICE_BOT_DISABLED);
  } else {
    io.emit(SocketEvent.VOICE_BOT_DISABLED);
  }
}

// ── Karaoke broadcasts ──────────────────────────────────────────────

export function broadcastKaraokeEnabled(): void {
  io.emit(SocketEvent.KARAOKE_ENABLED);
}

export function broadcastKaraokeDisabled(): void {
  io.emit(SocketEvent.KARAOKE_DISABLED);
}

export function broadcastVideoReady(payload: VideoReadyPayload): void {
  io.emit(SocketEvent.VIDEO_READY, payload);
}
