import { DAILY_SONG_LIMIT, FLAG_THRESHOLD, MAX_SONG_DURATION } from "@music-player/shared";
import { FLAG_THRESHOLD_ENV, SLACK_BOT_TOKEN, SLACK_MUSIC_CHANNEL_ID } from "./config.js";
import db from "./db.js";

export function getAppState(key: string): string | null {
  const row = db.prepare("SELECT value FROM app_state WHERE key = ?1").get(key) as {
    value: string;
  } | null;
  return row?.value ?? null;
}

export function setAppState(key: string, value: string): void {
  db.prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES (?1, ?2)").run(key, value);
}

export function getDailySongLimit(): number {
  const raw = getAppState("daily_song_limit");
  if (raw === null) return DAILY_SONG_LIMIT;
  const parsed = Number.parseInt(raw, 10);
  return Number.isNaN(parsed) || parsed < 0 ? DAILY_SONG_LIMIT : parsed;
}

export function getMaxSongDuration(): number {
  const raw = getAppState("max_song_duration");
  if (raw === null) return MAX_SONG_DURATION;
  const parsed = Number.parseInt(raw, 10);
  return Number.isNaN(parsed) || parsed < 0 ? MAX_SONG_DURATION : parsed;
}

export function getFlagThreshold(): number {
  const raw = getAppState("flag_threshold");
  if (raw !== null) {
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isNaN(parsed) && parsed >= 1) return parsed;
  }
  // Fall back to env var, then shared constant
  return FLAG_THRESHOLD_ENV > 0 ? FLAG_THRESHOLD_ENV : FLAG_THRESHOLD;
}

export async function postToMusic(text: string): Promise<void> {
  try {
    const res = await fetch("https://slack.com/api/chat.postMessage", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${SLACK_BOT_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        channel: SLACK_MUSIC_CHANNEL_ID,
        text,
      }),
    });
    if (!res.ok) {
      console.error(`[Slack] HTTP error posting message: ${res.status}`);
    } else {
      const json = (await res.json()) as { ok: boolean; error?: string };
      if (!json.ok) {
        console.error(`[Slack] API error: ${json.error}`);
      }
    }
  } catch (err) {
    console.error("[Slack] Failed to post message:", err);
  }
}
