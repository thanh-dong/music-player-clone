import type { PlaybackWindow } from "@music-player/shared";
import { HCM_TIMEZONE } from "@music-player/shared";
import { broadcastAudioFinished, broadcastNowPlayingChanged } from "./broadcast.js";
import db from "./db.js";
import { getAppState, setAppState } from "./slack-notify.js";
import { stopAudio } from "./stream-session.js";
import { msUntilHHMM } from "./time.js";
import { disableKaraoke, isKaraokeModeActive, isVideoSessionActive } from "./video-streaming.js";

export const OUTSIDE_SCHEDULE_AUTOPLAY_KEY = "outside_schedule_autoplay";

export function isOutsideScheduleAutoPlayEnabled(): boolean {
  return getAppState(OUTSIDE_SCHEDULE_AUTOPLAY_KEY) === "true";
}

export function setOutsideScheduleAutoPlayEnabled(enabled: boolean): void {
  setAppState(OUTSIDE_SCHEDULE_AUTOPLAY_KEY, enabled ? "true" : "");
}

// ── Active timer handles (keyed by "window-{id}-start" / "window-{id}-end") ──
const activeTimers = new Map<string, ReturnType<typeof setTimeout>>();

// ── Time helpers ─────────────────────────────────────────────────────────────

/** Returns current "HH:MM" string in the given IANA timezone. */
function currentHHMM(timezone: string): string {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(new Date());
  const hour = parts.find((p) => p.type === "hour")?.value ?? "00";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  // Intl may return "24:xx" at midnight — normalise
  return hour === "24" ? `00:${minute}` : `${hour}:${minute}`;
}

/** Convert "HH:MM" to total minutes since midnight. */
function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

// ── DB helpers ───────────────────────────────────────────────────────────────

function loadWindows(): PlaybackWindow[] {
  return db
    .prepare(
      "SELECT id, start_time, end_time, sort_order FROM playback_windows ORDER BY sort_order ASC, start_time ASC",
    )
    .all() as PlaybackWindow[];
}

// ── Public: validation ───────────────────────────────────────────────────────

export interface WindowInput {
  start_time: string;
  end_time: string;
}

/**
 * Validate a full set of windows for the schedule.
 * Rules:
 *  - start_time < end_time (no cross-midnight)
 *  - No overlapping time ranges
 *  - Minimum 5-minute gap between end of one window and start of next
 *
 * @param windows Array of windows to validate
 * @returns null if valid, error string if not
 */
export function validateWindows(windows: WindowInput[]): string | null {
  for (const w of windows) {
    if (toMinutes(w.start_time) >= toMinutes(w.end_time)) {
      return `Window ${w.start_time}–${w.end_time}: start must be before end`;
    }
  }

  // Sort a copy by start_time for gap/overlap checks
  const sorted = [...windows].sort((a, b) => toMinutes(a.start_time) - toMinutes(b.start_time));

  for (let i = 0; i < sorted.length - 1; i++) {
    const current = sorted[i];
    const next = sorted[i + 1];
    if (!current || !next) continue;
    const currentEnd = toMinutes(current.end_time);
    const nextStart = toMinutes(next.start_time);

    if (nextStart < currentEnd) {
      return `Windows ${current.start_time}–${current.end_time} and ${next.start_time}–${next.end_time} overlap`;
    }
    if (nextStart - currentEnd < 5) {
      return `Windows ${current.start_time}–${current.end_time} and ${next.start_time}–${next.end_time} need at least a 5-minute gap`;
    }
  }

  return null;
}

// ── Public: schedule guard ───────────────────────────────────────────────────

/**
 * Returns true if playback is currently allowed.
 * - Always returns true if schedule is disabled (safe default).
 * - Otherwise checks current time against configured windows.
 *
 * Demo sessions are naturally isolated: demo mode swaps the DB instance via
 * `setDbName()`, so the demo DB's app_state never has `schedule_enabled = "true"`,
 * meaning this function always returns true for demo sessions without any extra logic.
 */
export function isWithinSchedule(): boolean {
  const enabled = getAppState("schedule_enabled");
  if (enabled !== "true") return true; // disabled → always allow

  const timezone = getAppState("schedule_timezone") ?? HCM_TIMEZONE;
  const windows = loadWindows();

  if (windows.length === 0) return false; // enabled but no windows → block

  const now = currentHHMM(timezone);
  const nowMinutes = toMinutes(now);

  return windows.some(
    (w) => nowMinutes >= toMinutes(w.start_time) && nowMinutes < toMinutes(w.end_time),
  );
}

// ── Internal: single boundary timer ─────────────────────────────────────────

function armTimer(key: string, hhmm: string, timezone: string, callback: () => void): void {
  const existing = activeTimers.get(key);
  if (existing !== undefined) clearTimeout(existing);

  const ms = msUntilHHMM(hhmm, timezone);
  const hours = Math.floor(ms / 3_600_000);
  const mins = Math.floor((ms % 3_600_000) / 60_000);
  console.log(`[schedule] Timer "${key}" armed to fire in ${hours}h ${mins}m`);

  const handle = setTimeout(() => {
    activeTimers.delete(key);
    callback();
    // Re-arm for next day
    armTimer(key, hhmm, timezone, callback);
  }, ms);

  activeTimers.set(key, handle);
}

// ── Public: schedule management ──────────────────────────────────────────────

/** Cancel all active schedule timers. */
export function cancelPlaybackSchedule(): void {
  for (const [key, handle] of activeTimers) {
    clearTimeout(handle);
    console.log(`[schedule] Cancelled timer "${key}"`);
  }
  activeTimers.clear();
}

/**
 * (Re-)arm timers for all configured playback windows.
 * Call on server startup and after any admin config change.
 * Also immediately calls checkNowPlaying() if currently inside a window (handles server restarts).
 */
export function schedulePlaybackWindows(): void {
  cancelPlaybackSchedule();

  const enabled = getAppState("schedule_enabled");
  if (enabled !== "true") {
    console.log("[schedule] Schedule disabled, no timers armed");
    return;
  }

  const timezone = getAppState("schedule_timezone") ?? HCM_TIMEZONE;
  const windows = loadWindows();

  if (windows.length === 0) {
    console.log("[schedule] No windows configured, no timers armed");
    return;
  }

  const finishCurrentSong = getAppState("schedule_finish_current_song") !== "false";

  for (const w of windows) {
    // Window start → kick off playback (lazy import avoids circular dep with now-playing.ts)
    armTimer(`window-${w.id}-start`, w.start_time, timezone, () => {
      console.log(`[schedule] Window ${w.start_time}–${w.end_time} opened, checking now playing`);
      // If karaoke mode is armed but idle (no video playing), switch to audio automatically
      if (isKaraokeModeActive() && !isVideoSessionActive()) {
        console.log("[schedule] Karaoke idle at window open — switching to audio mode");
        disableKaraoke();
      }
      void import("./now-playing.js").then(({ checkNowPlaying }) => checkNowPlaying());
    });

    // Window end → stop or let current finish
    armTimer(`window-${w.id}-end`, w.end_time, timezone, () => {
      console.log(`[schedule] Window ${w.start_time}–${w.end_time} closed`);
      // If a karaoke video is actively playing, let it finish naturally — don't interrupt it.
      // The video pipeline drives its own auto-advance via videoFinishedCallback, and
      // isWithinSchedule() returning false will block any further advance after it ends.
      if (isVideoSessionActive()) {
        console.log(
          "[schedule] Karaoke video active at window close — letting it finish naturally",
        );
        setOutsideScheduleAutoPlayEnabled(false);
        return;
      }
      if (!finishCurrentSong) {
        console.log("[schedule] Stopping audio immediately (finish_current_song=false)");
        stopAudio();
        // Clear now_playing_id so checkNowPlaying() can pick the top song at the next window open.
        // The interrupted song keeps its votes — it will replay at the next window start.
        setAppState("now_playing_id", "");
        setOutsideScheduleAutoPlayEnabled(false);
        broadcastAudioFinished();
        broadcastNowPlayingChanged(null);
      }
      setOutsideScheduleAutoPlayEnabled(false);
      // If finishCurrentSong=true: do nothing here.
      // isWithinSchedule() will return false, blocking the next auto-advance naturally.
    });
  }

  // If currently inside a window, kick off playback now (handles server restart mid-window).
  // Deferred via setTimeout(0) so audio/socket infrastructure finishes binding before we try to play.
  if (isWithinSchedule()) {
    console.log("[schedule] Currently inside a window on startup, deferring checkNowPlaying");
    setTimeout(() => {
      // If karaoke mode is idle (restored flag only, no pipeline on restart), switch to audio
      if (isKaraokeModeActive() && !isVideoSessionActive()) {
        console.log("[schedule] Karaoke idle at startup window — switching to audio mode");
        disableKaraoke();
      }
      void import("./now-playing.js").then(({ checkNowPlaying }) => checkNowPlaying());
    }, 0);
  }
}
