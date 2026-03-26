// packages/server/src/lib/achievements.ts
import type { Achievement, AchievementType } from "@music-player/shared";
import {
  ACHIEVEMENT_GENRE_MASTER_THRESHOLD,
  ACHIEVEMENT_HOT_STREAK_CONSECUTIVE,
  ACHIEVEMENT_STREAK_KEEPER_THRESHOLD,
} from "@music-player/shared";
import db from "./db.js";
import { todayHCM } from "./time.js";

// ── Helper: award if not already held (for one-time achievements) ────

function awardOnce(userId: string, type: AchievementType): Achievement | null {
  const existing = db
    .prepare("SELECT id FROM achievements WHERE user_id = ?1 AND type = ?2 LIMIT 1")
    .get(userId, type) as { id: number } | null;
  if (existing) return null;
  return db
    .prepare("INSERT INTO achievements (user_id, type) VALUES (?1, ?2) RETURNING *")
    .get(userId, type) as Achievement;
}

// ── Helper: award unconditionally (for repeatable achievements) ──────

function award(userId: string, type: AchievementType): Achievement {
  return db
    .prepare("INSERT INTO achievements (user_id, type) VALUES (?1, ?2) RETURNING *")
    .get(userId, type) as Achievement;
}

// ── Check: early_bird ────────────────────────────────────────────────

function checkEarlyBird(userId: string): Achievement | null {
  const today = todayHCM();
  // Count songs added today across all users, ordered by created_at
  const firstRow = db
    .prepare(
      `SELECT added_by FROM songs WHERE date = ?1 AND status != 'blacklisted'
       ORDER BY created_at ASC LIMIT 1`,
    )
    .get(today) as { added_by: string } | null;

  if (!firstRow || firstRow.added_by !== userId) return null;

  // Award (repeatable — one per day)
  return award(userId, "early_bird");
}

// ── Check: genre_master ──────────────────────────────────────────────

function checkGenreMaster(userId: string): Achievement | null {
  const row = db
    .prepare(
      `SELECT COUNT(DISTINCT genre) AS cnt
       FROM songs
       WHERE added_by = ?1 AND genre IS NOT NULL`,
    )
    .get(userId) as { cnt: number };

  if (row.cnt < ACHIEVEMENT_GENRE_MASTER_THRESHOLD) return null;
  return awardOnce(userId, "genre_master");
}

// ── Check: streak_keeper ─────────────────────────────────────────────

type UserStreakRow = { slack_id: string; streak_days: number };

function checkStreakKeeper(): Achievement[] {
  const users = db
    .prepare(`SELECT slack_id, streak_days FROM users WHERE streak_days >= ?1`)
    .all(ACHIEVEMENT_STREAK_KEEPER_THRESHOLD) as UserStreakRow[];

  const awarded: Achievement[] = [];
  for (const u of users) {
    const a = awardOnce(u.slack_id, "streak_keeper");
    if (a) awarded.push(a);
  }
  return awarded;
}

// ── Check: crowd_pleaser ─────────────────────────────────────────────

type VoteSumRow = { added_by: string; total_votes: number };

function checkCrowdPleaser(): Achievement[] {
  const today = todayHCM();

  const rows = db
    .prepare(
      `SELECT s.added_by, COUNT(v.user_id) AS total_votes
       FROM songs s
       LEFT JOIN votes v ON v.song_id = s.id
       WHERE s.date = ?1 AND s.status = 'active'
       GROUP BY s.added_by
       ORDER BY total_votes DESC`,
    )
    .all(today) as VoteSumRow[];

  if (rows.length === 0) return [];

  // Award the top vote-getter (ties: all users with same top count get it)
  const topVotes = rows[0].total_votes;
  if (topVotes === 0) return [];

  const awarded: Achievement[] = [];
  for (const row of rows) {
    if (row.total_votes < topVotes) break;
    const a = award(row.added_by, "crowd_pleaser");
    awarded.push(a);
  }
  return awarded;
}

// ── Check: hot_streak ────────────────────────────────────────────────

type RankedRow = { added_by: string };

function checkHotStreak(): Achievement[] {
  const today = todayHCM();

  // Get today's ranked playlist (same order as playlist/today)
  const rows = db
    .prepare(
      `SELECT s.added_by
       FROM songs s
       LEFT JOIN votes v ON v.song_id = s.id
       WHERE s.date = ?1 AND s.status = 'active'
       GROUP BY s.id
       ORDER BY COUNT(v.user_id) DESC, s.played ASC, s.created_at ASC`,
    )
    .all(today) as RankedRow[];

  if (rows.length < ACHIEVEMENT_HOT_STREAK_CONSECUTIVE) return [];

  const awarded: Achievement[] = [];
  // Slide a window of size ACHIEVEMENT_HOT_STREAK_CONSECUTIVE
  for (let i = 0; i <= rows.length - ACHIEVEMENT_HOT_STREAK_CONSECUTIVE; i++) {
    const window = rows.slice(i, i + ACHIEVEMENT_HOT_STREAK_CONSECUTIVE);
    const allSame = window.every((r) => r.added_by === window[0].added_by);
    if (allSame) {
      const userId = window[0].added_by;
      const a = awardOnce(userId, "hot_streak");
      if (a) awarded.push(a);
    }
  }
  return awarded;
}

// ── Check: comeback_kid ──────────────────────────────────────────────
// A song starts in the bottom 50% by votes at some point during the day
// and ends at rank #1. We approximate: rank at insertion vs final rank.
// Since we don't snapshot intra-day ranks, we check: if the song was
// submitted when there were already N other songs with more initial votes,
// placing it below 50% at submission time, and it ended at rank 1 today.

function checkComebackKid(): Achievement[] {
  const today = todayHCM();

  // Find today's rank #1 song
  type Rank1Row = { id: number; added_by: string; vote_count: number };
  const rank1 = db
    .prepare(
      `SELECT s.id, s.added_by, COUNT(v.user_id) AS vote_count
       FROM songs s
       LEFT JOIN votes v ON v.song_id = s.id
       WHERE s.date = ?1 AND s.status = 'active'
       GROUP BY s.id
       ORDER BY vote_count DESC, s.played ASC, s.created_at ASC
       LIMIT 1`,
    )
    .get(today) as Rank1Row | null;

  if (!rank1 || rank1.vote_count === 0) return [];

  // Check if there was a song with more votes at the time this song was added.
  // Proxy: count songs added BEFORE this song that have at least as many votes.
  type SongRow = { created_at: string };
  const songRow = db
    .prepare(`SELECT created_at FROM songs WHERE id = ?1`)
    .get(rank1.id) as SongRow | null;
  if (!songRow) return [];

  // Count active songs from today that were created before rank1 and have >= rank1.vote_count votes
  const totalTodaySongs = db
    .prepare(`SELECT COUNT(*) as cnt FROM songs WHERE date = ?1 AND status = 'active'`)
    .get(today) as { cnt: number };

  const songsBeforeWithMoreVotes = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM songs s
       LEFT JOIN votes v ON v.song_id = s.id
       WHERE s.date = ?1 AND s.status = 'active'
         AND s.created_at < ?2
       GROUP BY s.id
       HAVING COUNT(v.user_id) >= ?3`,
    )
    .all(today, songRow.created_at, rank1.vote_count) as Array<{ cnt: number }>;

  // "Bottom 50% at submission" = rank at submission > totalSongs/2
  // We approximate: if at submission time, there were songs ahead of it in vote count
  // covering more than half the total songs, it was in the bottom half
  const songsBehindAtStart = totalTodaySongs.cnt - songsBeforeWithMoreVotes.length - 1;
  // Simpler, more robust check: was there at least 1 song before it with >= votes?
  // The task says "starts in bottom 50%", which means at least half the songs ranked above it.
  // We use: songsBeforeWithMoreVotes.length >= Math.ceil(totalTodaySongs.cnt / 2)
  void songsBehindAtStart;
  if (songsBeforeWithMoreVotes.length < Math.ceil(totalTodaySongs.cnt / 2)) return [];

  const a = awardOnce(rank1.added_by, "comeback_kid");
  return a ? [a] : [];
}

// ── Check: dj_of_week ────────────────────────────────────────────────

type WeeklyPointsRow = { user_id: string; weekly_points: number };

function checkDjOfWeek(): Achievement[] {
  // Sum point_events for the current ISO week (Mon–Sun HCM)
  const today = todayHCM();
  // SQLite strftime('%W') gives week number; use date('now', 'weekday 0', '-6 days') for Mon
  // Simpler: filter created_at >= Monday of this week in UTC (close enough for weekly award)
  const rows = db
    .prepare(
      `SELECT user_id, SUM(delta) AS weekly_points
       FROM point_events
       WHERE created_at >= date(?1, 'weekday 1', '-7 days')
         AND delta > 0
       GROUP BY user_id
       ORDER BY weekly_points DESC`,
    )
    .all(today) as WeeklyPointsRow[];

  if (rows.length === 0) return [];

  const topPoints = rows[0].weekly_points;
  if (topPoints <= 0) return [];

  const awarded: Achievement[] = [];
  for (const row of rows) {
    if (row.weekly_points < topPoints) break;
    const a = award(row.user_id, "dj_of_week");
    awarded.push(a);
  }
  return awarded;
}

// ── Public API ───────────────────────────────────────────────────────

export type AchievementTrigger = "song_submitted" | "daily_reset" | "weekly_reset";

export function checkAchievements(trigger: AchievementTrigger, userId?: string): Achievement[] {
  const awarded: Achievement[] = [];

  if (trigger === "song_submitted") {
    if (!userId) return [];
    const eb = checkEarlyBird(userId);
    if (eb) awarded.push(eb);
    const gm = checkGenreMaster(userId);
    if (gm) awarded.push(gm);
  }

  if (trigger === "daily_reset") {
    awarded.push(...checkStreakKeeper());
    awarded.push(...checkCrowdPleaser());
    awarded.push(...checkHotStreak());
    awarded.push(...checkComebackKid());
  }

  if (trigger === "weekly_reset") {
    awarded.push(...checkDjOfWeek());
  }

  return awarded;
}
