import { isPlaybackBlocked } from "./binary-manager.js";
import {
  broadcastNowPlayingChanged,
  broadcastVoiceAnnouncement,
  getRankedSongs,
} from "./broadcast.js";
import db from "./db.js";
import { isKaraokeModeActive } from "./karaoke-state.js";
import {
  isOutsideScheduleAutoPlayEnabled,
  isWithinSchedule,
  setOutsideScheduleAutoPlayEnabled,
} from "./playback-schedule.js";
import { getAppState, postToMusic, setAppState } from "./slack-notify.js";
import {
  consumePrefetchedAutoAdvanceSource,
  isAudioPlaying,
  isAudioProcessing,
  playAudio,
} from "./stream-session.js";
import { yesterdayHCM } from "./time.js";
import { isVideoSessionActive, onSongChanged } from "./video-streaming.js";

type CheckNowPlayingOptions = {
  isAutoAdvance?: boolean;
  previousNowPlayingId?: string;
};

type FallbackSnapshotSong = {
  id: number;
  youtube_id: string;
  title: string;
  thumbnail_url: string | null;
  added_by_name: string;
  vote_count: number;
  duration_seconds: number | null;
};

/**
 * When today's queue is empty, find the next fallback song from yesterday's
 * history snapshot. Returns the song after the previously-playing one, or
 * the first song if nothing was playing / the last song just finished.
 */
function getNextFallbackSong(previousId: string | undefined): FallbackSnapshotSong | null {
  const yesterday = yesterdayHCM();
  const historyRow = db.prepare("SELECT snapshot FROM history WHERE date = ?1").get(yesterday) as {
    snapshot: string;
  } | null;

  if (!historyRow) return null;

  let songs: FallbackSnapshotSong[];
  try {
    songs = JSON.parse(historyRow.snapshot) as FallbackSnapshotSong[];
  } catch {
    return null;
  }

  if (songs.length === 0) return null;

  if (!previousId) return songs[0];

  const prevIdx = songs.findIndex((s) => String(s.id) === previousId);
  if (prevIdx === -1) return songs[0];

  // Next song in the fallback list, wrapping around
  const nextIdx = (prevIdx + 1) % songs.length;
  return songs[nextIdx];
}

export async function checkNowPlaying(
  poster: (text: string) => Promise<void> = postToMusic,
  options: CheckNowPlayingOptions = {},
): Promise<void> {
  // Don't start playback while a binary update is running
  if (isPlaybackBlocked()) {
    console.log("[now-playing] Playback blocked: binary update in progress, skipping advance");
    return;
  }

  // Block auto-advance outside scheduled windows (safe default: allow if disabled)
  const allowOutsideScheduleAutoPlay = options.isAutoAdvance && isOutsideScheduleAutoPlayEnabled();
  if (!isWithinSchedule() && !allowOutsideScheduleAutoPlay) {
    console.log("[now-playing] Outside playback schedule, skipping advance");
    return;
  }

  // Don't start another session while current audio is playing OR still processing.
  if (isAudioPlaying() || isAudioProcessing()) {
    console.log("[now-playing] Audio busy (playing/processing), skipping advance");
    return;
  }

  // Don't advance while a karaoke video pipeline is active — it drives its own advance on finish.
  if (isKaraokeModeActive() && isVideoSessionActive()) {
    console.log("[now-playing] Karaoke video active, skipping advance");
    return;
  }

  const ranked = getRankedSongs();

  // ── Fallback: if today's queue is empty, try yesterday's history ───
  if (ranked.length === 0 && options.isAutoAdvance) {
    const fallbackSong = getNextFallbackSong(options.previousNowPlayingId);
    if (!fallbackSong) {
      if (allowOutsideScheduleAutoPlay) {
        setOutsideScheduleAutoPlayEnabled(false);
      }
      console.log("[now-playing] Queue empty & no fallback, nothing to advance to");
      return;
    }

    console.log("[now-playing] Fallback advance to:", fallbackSong.id, fallbackSong.title);
    setAppState("now_playing_id", String(fallbackSong.id));
    broadcastNowPlayingChanged({
      id: fallbackSong.id,
      youtube_id: fallbackSong.youtube_id,
      title: fallbackSong.title,
      thumbnail_url: fallbackSong.thumbnail_url,
      added_by: "",
      date: yesterdayHCM(),
      status: "active",
      created_at: "",
      vote_count: fallbackSong.vote_count,
      played: 1,
      rank: 0,
    });

    // In karaoke mode, switch the video pipeline instead of starting audio
    if (isKaraokeModeActive()) {
      void onSongChanged(fallbackSong.youtube_id);
    } else {
      void playAudio(
        fallbackSong.youtube_id,
        fallbackSong.title,
        fallbackSong.thumbnail_url,
        fallbackSong.duration_seconds,
      );
    }
    return;
  }

  if (ranked.length === 0) {
    if (allowOutsideScheduleAutoPlay) {
      setOutsideScheduleAutoPlayEnabled(false);
    }
    console.log("[now-playing] Queue empty, nothing to advance to");
    return;
  }

  const top = ranked[0];
  const previousId = getAppState("now_playing_id");

  console.log(
    "[now-playing] Next candidate:",
    top.id,
    top.title,
    "| previous now_playing_id:",
    previousId,
  );

  // Prevent duplicate triggers from rapid manual calls, but allow replay
  // on auto-advance (song finished naturally) — enables single-song looping.
  if (String(top.id) === previousId && !options.isAutoAdvance) {
    console.log("[now-playing] Same song as previous, skipping (not auto-advance)");
    return;
  }

  setAppState("now_playing_id", String(top.id));

  const nameRow = db
    .prepare(
      "SELECT COALESCE(alias_name, display_name) AS display_name FROM users WHERE slack_id = ?1",
    )
    .get(top.added_by) as { display_name: string } | null;
  const displayName = nameRow?.display_name ?? top.added_by;
  const text = `🎵 Now Playing: *${top.title}* — added by @${displayName}`;
  // Fire-and-forget — don't block auto-advance on Slack delivery
  poster(text).catch((err) => console.error("[now-playing] Slack notify failed:", err));
  broadcastNowPlayingChanged(top);

  // Voice bot announcement — fire and forget, don't block audio playback
  void import("./voice-bot.js")
    .then(({ prepareAnnouncement }) => prepareAnnouncement(top.title, displayName, top.id))
    .then((announcement) => {
      if (announcement) {
        console.log("[now-playing] Broadcasting voice announcement");
        broadcastVoiceAnnouncement(announcement);
      }
    })
    .catch((err) => {
      console.error("[now-playing] Voice announcement failed (non-fatal):", err);
    });

  // Start streaming audio for the new now-playing song
  const durationRow = db
    .prepare("SELECT duration_seconds FROM songs WHERE id = ?1")
    .get(top.id) as { duration_seconds: number | null } | null;

  console.log("[now-playing] Starting playback for:", top.id, top.title);
  const sourceUrlOverride = options.isAutoAdvance
    ? consumePrefetchedAutoAdvanceSource(top.youtube_id)
    : undefined;

  // In karaoke mode, skip audio — video pipeline handles playback via onSongChanged
  if (!isKaraokeModeActive()) {
    void playAudio(
      top.youtube_id,
      top.title,
      top.thumbnail_url,
      durationRow?.duration_seconds ?? null,
      sourceUrlOverride,
    );
  }

  // If karaoke is active, switch the video pipeline to the new song
  void onSongChanged(top.youtube_id);
}
