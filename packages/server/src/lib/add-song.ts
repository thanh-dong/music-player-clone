import type { Song } from "@music-player/shared";
import {
  DEFAULT_GENRE_LIST,
  extractYoutubeId,
  normalizeYoutubeUrl,
  POINTS_SONG_SUBMITTED,
} from "@music-player/shared";
import { checkAchievements } from "./achievements.js";
import {
  broadcastQueueUpdated,
  broadcastSongAdded,
  getRankedSongs,
  scheduleDebouncedLeaderboardBroadcast,
} from "./broadcast.js";
import { ADMIN_SLACK_ID } from "./config.js";
import db from "./db.js";
import { generateAndStoreIntroduction } from "./llm-intro.js";
import { awardPoints } from "./points.js";
import { getDailySongLimit, getMaxSongDuration } from "./slack-notify.js";
import { todayHCM } from "./time.js";
import { fetchVideoMetadata } from "./youtube.js";

export interface AddSongInput {
  youtube_url: string;
  genre?: string;
}

export type AddSongResult =
  | { success: true; song: Song; todayCount: number }
  | { success: false; error: string; status: 400 | 409 };

export { extractYoutubeId } from "@music-player/shared";

export async function addSongCore(slackId: string, input: AddSongInput): Promise<AddSongResult> {
  console.log(
    "[addSongCore] Starting addSongCore for slackId:",
    slackId,
    "youtube_url:",
    input.youtube_url,
  );
  const youtubeId = extractYoutubeId(input.youtube_url);
  if (!youtubeId) {
    return { success: false, error: "Invalid YouTube URL", status: 400 };
  }

  const today = todayHCM();

  // Check daily limit: count active songs + removed-but-already-played songs.
  // Removing an unplayed song frees the slot; removing a played song does not.
  const countRow = db
    .prepare(
      "SELECT COUNT(*) as count FROM songs WHERE added_by = ?1 AND date = ?2 AND (status = 'active' OR (status = 'removed' AND played = 1))",
    )
    .get(slackId, today) as { count: number };

  const userRow = db.prepare("SELECT is_admin FROM users WHERE slack_id = ?1").get(slackId) as {
    is_admin: number;
  } | null;
  const isPrivilegedUser =
    userRow?.is_admin === 1 || (ADMIN_SLACK_ID !== "" && slackId === ADMIN_SLACK_ID);

  const dailyLimit = getDailySongLimit();
  if (!isPrivilegedUser && dailyLimit > 0 && countRow.count >= dailyLimit) {
    return { success: false, error: "Daily limit reached", status: 409 };
  }

  // Check blacklisted songs
  const blacklisted = db
    .prepare("SELECT youtube_id FROM blacklisted_songs WHERE youtube_id = ?1")
    .get(youtubeId) as { youtube_id: string } | null;
  if (blacklisted) {
    return { success: false, error: "This song has been blacklisted", status: 409 };
  }

  // Check for an existing song record today (any status)
  const existing = db
    .prepare("SELECT id, status FROM songs WHERE youtube_id = ?1 AND date = ?2")
    .get(youtubeId, today) as { id: number; status: string } | null;

  if (existing?.status === "active") {
    return { success: false, error: "Song already in today's queue", status: 409 };
  }

  // Fetch video metadata (Data API with oEmbed fallback)
  const metadata = await fetchVideoMetadata(youtubeId);
  if (!metadata) {
    return { success: false, error: "Video not found or unavailable", status: 400 };
  }

  const title = metadata.title;
  const thumbnailUrl = metadata.thumbnail_url;

  // Detect genre from tags (match against known genres, case-insensitive)
  const matchedGenre = metadata.tags.reduce<string | null>((found, tag) => {
    if (found) return found;
    const match = DEFAULT_GENRE_LIST.find((g) => g.toLowerCase() === tag.toLowerCase());
    return match ?? null;
  }, null);
  const detectedGenre = input.genre ?? matchedGenre;

  // Check max song duration (admins bypass this)
  const maxDuration = getMaxSongDuration();
  if (
    !isPrivilegedUser &&
    maxDuration > 0 &&
    metadata.duration_seconds !== null &&
    metadata.duration_seconds > maxDuration
  ) {
    const limitMin = Math.round(maxDuration / 60);
    const songMin = Math.round(metadata.duration_seconds / 60);
    return {
      success: false,
      error: `Song is too long (${songMin} min). Maximum allowed is ${limitMin} min.`,
      status: 400,
    };
  }

  // Check blocked genres (user-provided or auto-detected)
  if (detectedGenre) {
    const blockedGenre = db
      .prepare("SELECT genre FROM blocked_genres WHERE LOWER(genre) = LOWER(?1)")
      .get(detectedGenre) as { genre: string } | null;
    if (blockedGenre) {
      return { success: false, error: "Songs of this genre are not allowed", status: 409 };
    }
  }

  let song: Song;

  if (existing) {
    // Reactivate the removed/suspended row instead of inserting a new one
    // (UNIQUE constraint on youtube_id + date prevents a second INSERT)
    song = db
      .prepare(
        `UPDATE songs
         SET status = 'active', added_by = ?1, title = ?2, thumbnail_url = ?3,
             genre = ?4, duration_seconds = ?5, played = 0, sort_position = NULL
         WHERE id = ?6
         RETURNING *`,
      )
      .get(
        slackId,
        title,
        thumbnailUrl,
        detectedGenre,
        metadata.duration_seconds,
        existing.id,
      ) as Song;
    // Clear stale votes so the reactivated song re-enters with a fresh count of 1
    db.prepare("DELETE FROM votes WHERE song_id = ?1").run(song.id);
  } else {
    // Insert song
    song = db
      .prepare(
        `INSERT INTO songs (youtube_url, youtube_id, title, thumbnail_url, added_by, date, genre, duration_seconds)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
         RETURNING *`,
      )
      .get(
        normalizeYoutubeUrl(input.youtube_url) ?? input.youtube_url,
        youtubeId,
        title,
        thumbnailUrl,
        slackId,
        today,
        detectedGenre,
        metadata.duration_seconds,
      ) as Song;
  }

  // Auto-vote: submitter implicitly votes for their own song (no points awarded)
  db.prepare("INSERT OR IGNORE INTO votes (song_id, user_id) VALUES (?1, ?2)").run(
    song.id,
    slackId,
  );

  awardPoints(slackId, POINTS_SONG_SUBMITTED, "song_submitted", String(song.id));
  checkAchievements("song_submitted", slackId);
  scheduleDebouncedLeaderboardBroadcast();

  broadcastSongAdded(song);
  broadcastQueueUpdated(getRankedSongs());

  // Fire-and-forget: generate MC introduction via LLM
  const nameRow = db.prepare("SELECT display_name FROM users WHERE slack_id = ?1").get(slackId) as {
    display_name: string;
  } | null;
  const displayName = nameRow?.display_name ?? slackId;
  void generateAndStoreIntroduction(song.id, title, displayName, detectedGenre ?? null).catch(
    (err) => console.error("[addSongCore] LLM intro generation failed (non-fatal):", err),
  );

  return { success: true, song, todayCount: countRow.count + 1 };
}
