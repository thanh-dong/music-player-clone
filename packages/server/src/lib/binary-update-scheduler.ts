import type { BinaryAutoUpdateConfig } from "@music-player/shared";
import { HCM_TIMEZONE } from "@music-player/shared";
import { checkUpdate, isAnyUpdateRunning, updateBinary } from "./binary-manager.js";
import {
  broadcastAudioFinished,
  broadcastBinaryUpdateProgress,
  broadcastNowPlayingChanged,
} from "./broadcast.js";
import { getAppState, setAppState } from "./slack-notify.js";
import { stopAudio } from "./stream-session.js";
import { msUntilHHMM } from "./time.js";
import { disableKaraoke, isKaraokeModeActive, isVideoSessionActive } from "./video-streaming.js";

// ── app_state keys ──────────────────────────────────────────────────────────
const KEY_ENABLED = "binary_auto_update_enabled";
const KEY_TIME = "binary_auto_update_time";

// ── Timer handle ────────────────────────────────────────────────────────────
let activeTimer: ReturnType<typeof setTimeout> | null = null;

// ── Core: run the auto-update ───────────────────────────────────────────────

async function runScheduledUpdate(): Promise<void> {
  console.log("[binary-auto-update] Scheduled auto-update triggered");

  // Skip if a manual update is already running
  if (isAnyUpdateRunning()) {
    console.log("[binary-auto-update] Skipped — manual update already in progress");
    return;
  }

  // Check both binaries for updates
  const [ytDlpCheck, ffmpegCheck] = await Promise.all([
    checkUpdate("yt-dlp"),
    checkUpdate("ffmpeg"),
  ]);

  const needsYtDlp = ytDlpCheck.updateAvailable;
  const needsFfmpeg = ffmpegCheck.updateAvailable;

  if (!needsYtDlp && !needsFfmpeg) {
    console.log("[binary-auto-update] Both binaries are up to date, nothing to do");
    return;
  }

  // Tear down karaoke/video session if active
  if (isKaraokeModeActive() || isVideoSessionActive()) {
    console.log("[binary-auto-update] Disabling karaoke before update");
    disableKaraoke();
  }

  // Stop playback before updating
  stopAudio();
  setAppState("now_playing_id", "");
  broadcastAudioFinished();
  broadcastNowPlayingChanged(null);

  // Update yt-dlp first, then FFmpeg (sequential)
  if (needsYtDlp) {
    console.log("[binary-auto-update] Updating yt-dlp...");
    await updateBinary("yt-dlp", (payload) => {
      console.log(`[binary-auto-update] yt-dlp: ${payload.step}`, payload.error ?? "");
      broadcastBinaryUpdateProgress(payload);
    });
  }

  if (needsFfmpeg) {
    // Re-check that no manual update started while yt-dlp was updating
    if (isAnyUpdateRunning()) {
      console.log("[binary-auto-update] Skipping FFmpeg — another update started");
      return;
    }
    console.log("[binary-auto-update] Updating FFmpeg...");
    await updateBinary("ffmpeg", (payload) => {
      console.log(`[binary-auto-update] ffmpeg: ${payload.step}`, payload.error ?? "");
      broadcastBinaryUpdateProgress(payload);
    });
  }

  console.log("[binary-auto-update] Scheduled update complete");
}

// ── Public API ──────────────────────────────────────────────────────────────

/** Read current config from app_state. */
export function getBinaryAutoUpdateConfig(): BinaryAutoUpdateConfig {
  return {
    enabled: getAppState(KEY_ENABLED) === "true",
    time: getAppState(KEY_TIME) ?? "03:00",
  };
}

/** Save config to app_state and re-arm (or cancel) the timer. */
export function setBinaryAutoUpdateConfig(config: {
  enabled?: boolean;
  time?: string;
}): BinaryAutoUpdateConfig {
  if (config.enabled !== undefined) {
    setAppState(KEY_ENABLED, config.enabled ? "true" : "false");
  }
  if (config.time !== undefined) {
    setAppState(KEY_TIME, config.time);
  }
  scheduleBinaryAutoUpdate();
  return getBinaryAutoUpdateConfig();
}

/** Cancel the active timer. */
export function cancelBinaryAutoUpdate(): void {
  if (activeTimer !== null) {
    clearTimeout(activeTimer);
    activeTimer = null;
    console.log("[binary-auto-update] Timer cancelled");
  }
}

/**
 * (Re-)arm the daily auto-update timer.
 * Call on server startup and after any config change.
 */
export function scheduleBinaryAutoUpdate(): void {
  cancelBinaryAutoUpdate();

  const config = getBinaryAutoUpdateConfig();
  if (!config.enabled) {
    console.log("[binary-auto-update] Disabled, no timer armed");
    return;
  }

  const timezone = getAppState("schedule_timezone") ?? HCM_TIMEZONE;
  const ms = msUntilHHMM(config.time, timezone);
  const hours = Math.floor(ms / 3_600_000);
  const mins = Math.floor((ms % 3_600_000) / 60_000);
  console.log(
    `[binary-auto-update] Timer armed for ${config.time} (${timezone}), fires in ${hours}h ${mins}m`,
  );

  activeTimer = setTimeout(() => {
    activeTimer = null;
    void runScheduledUpdate().finally(() => {
      // Re-arm for next day
      scheduleBinaryAutoUpdate();
    });
  }, ms);
}
