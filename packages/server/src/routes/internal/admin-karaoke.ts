import { Hono } from "hono";
import { z } from "zod";
import { broadcastAudioFinished, broadcastKaraokeEnabled } from "../../lib/broadcast.js";
import { isDemoContext } from "../../lib/db.js";
import type { AuthEnv } from "../../lib/middleware.js";
import { checkNowPlaying } from "../../lib/now-playing.js";
import { setAppState } from "../../lib/slack-notify.js";
import { getCurrentStreamInfo, stopAudio } from "../../lib/stream-session.js";
import { validateBody } from "../../lib/validate.js";
import {
  ensurePreferredKaraokeSource,
  PreferredCodecUnavailableError,
} from "../../lib/video-pipeline.js";
import { disableKaraoke, enableKaraoke, isKaraokeModeActive } from "../../lib/video-streaming.js";

const app = new Hono<AuthEnv>();

const sessionSchema = z.object({
  session_id: z.string(),
});

/**
 * POST /internal/admin/karaoke/enable
 * Enables karaoke mode. Starts the video pipeline for the now-playing song.
 * Returns 403 in demo sessions. Returns 409 if no song is currently playing.
 */
app.post("/karaoke/enable", async (c): Promise<Response> => {
  if (isDemoContext()) {
    return c.json({ success: false, error: "Not available in demo mode" }, 403);
  }

  const body = c.get("body");
  const [, error] = validateBody(sessionSchema, body, c);
  if (error) return error;

  if (isKaraokeModeActive()) {
    return c.json({ success: false, error: "Karaoke mode is already active" }, 409);
  }

  const streamInfo = getCurrentStreamInfo();

  if (streamInfo?.youtubeId) {
    try {
      await ensurePreferredKaraokeSource(streamInfo.youtubeId);
    } catch (error) {
      if (error instanceof PreferredCodecUnavailableError) {
        return c.json({ success: false, error: error.message }, 422);
      }

      throw error;
    }
  }

  if (!streamInfo) {
    // Standby enable should only arm karaoke mode; it must not inherit a stale
    // now-playing selection from an earlier audio/video session.
    setAppState("now_playing_id", "");
  }

  // Stop audio and notify clients so their players reset immediately
  if (streamInfo) {
    stopAudio();
    broadcastAudioFinished();
  }

  broadcastKaraokeEnabled();

  // Fire and forget — if no stream, video starts via onSongChanged when song plays
  void enableKaraoke(streamInfo?.youtubeId);

  return c.json({ success: true });
});

/**
 * POST /internal/admin/karaoke/disable
 * Disables karaoke mode. Closes all video clients, broadcasts karaoke:disabled,
 * then starts audio playback for the current top song.
 */
app.post("/karaoke/disable", (c): Response => {
  if (isDemoContext()) {
    return c.json({ success: false, error: "Not available in demo mode" }, 403);
  }

  const body = c.get("body");
  const [, error] = validateBody(sessionSchema, body, c);
  if (error) return error;

  disableKaraoke();

  // Clear now_playing_id so checkNowPlaying doesn't skip the current song
  // (it was set during karaoke and would look like "same song already playing")
  setAppState("now_playing_id", "");

  // Start audio for the top-ranked song
  void checkNowPlaying();

  return c.json({ success: true });
});

export { app as adminKaraokeRoutes };
