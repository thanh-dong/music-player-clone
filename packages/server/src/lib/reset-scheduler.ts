import { HCM_TIMEZONE } from "@music-player/shared";
import { checkAchievements } from "./achievements.js";
import { broadcastQueueReset } from "./broadcast.js";
import db from "./db.js";
import { setOutsideScheduleAutoPlayEnabled } from "./playback-schedule.js";
import { postToMusic, setAppState } from "./slack-notify.js";
import { todayHCM, yesterdayHCM } from "./time.js";

// Prepared statements for streak updates
const stmtIncrementStreak = db.prepare(
  `UPDATE users SET streak_days = streak_days + 1, last_active_date = ?1 WHERE slack_id = ?2`,
);
const stmtResetStreak = db.prepare(
  `UPDATE users SET streak_days = 1, last_active_date = ?1 WHERE slack_id = ?2`,
);
const stmtZeroStreak = db.prepare(
  `UPDATE users SET streak_days = 0
   WHERE slack_id NOT IN (SELECT DISTINCT added_by FROM songs WHERE date = ?1 AND status != 'blacklisted')
     AND (last_active_date IS NULL OR last_active_date != ?1)`,
);
const stmtGetActiveSongUsers = db.prepare(
  `SELECT DISTINCT added_by AS slack_id FROM songs WHERE date = ?1 AND status != 'blacklisted'`,
);
const stmtGetUserLastActive = db.prepare(`SELECT last_active_date FROM users WHERE slack_id = ?1`);

// Subtract one calendar day from an ISO date string ("YYYY-MM-DD")
function subtractOneDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * For each user: if they submitted at least 1 song on `date`,
 * increment or reset streak accordingly. If they did NOT submit,
 * zero out their streak (unless they already have last_active_date === date).
 *
 * @param date ISO date string in HCM timezone (e.g. "2025-02-27")
 */
export function updateStreaks(date: string): void {
  const yesterday = subtractOneDay(date);

  const activeUsers = stmtGetActiveSongUsers.all(date) as Array<{ slack_id: string }>;

  for (const { slack_id } of activeUsers) {
    const row = stmtGetUserLastActive.get(slack_id) as { last_active_date: string | null } | null;
    if (!row) continue;

    if (row.last_active_date === yesterday) {
      stmtIncrementStreak.run(date, slack_id);
    } else {
      stmtResetStreak.run(date, slack_id);
    }
  }

  stmtZeroStreak.run(date);
}

export function scheduleDailyReset(): void {
  const msUntilMidnight = getMsUntilMidnightHCM();
  setTimeout(() => {
    runDailyReset();
    scheduleDailyReset();
  }, msUntilMidnight);
  const hours = Math.floor(msUntilMidnight / 3_600_000);
  const mins = Math.floor((msUntilMidnight % 3_600_000) / 60_000);
  console.log(`[Reset] Next daily reset in ${hours}h ${mins}m`);
}

function getMsUntilMidnightHCM(): number {
  const now = new Date();
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: HCM_TIMEZONE,
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  const second = Number(parts.find((p) => p.type === "second")?.value ?? 0);

  const msElapsedToday = (hour * 3600 + minute * 60 + second) * 1000;
  const msInDay = 24 * 60 * 60 * 1000;
  return msInDay - msElapsedToday;
}

type SnapshotRow = {
  id: number;
  youtube_id: string;
  title: string;
  thumbnail_url: string | null;
  added_by_name: string;
  vote_count: number;
  created_at: string;
  duration_seconds: number | null;
};

type SummaryRow = {
  title: string;
  vote_count: number;
  added_by_name: string;
};

type ActiveUserRow = {
  display_name: string;
  song_count: number;
};

export function buildDailySummary(date: string): string | null {
  const topRow = db
    .prepare(
      `SELECT s.title, COUNT(v.user_id) AS vote_count, COALESCE(u.alias_name, u.display_name) AS added_by_name
       FROM songs s
       LEFT JOIN votes v ON v.song_id = s.id
       JOIN users u ON u.slack_id = s.added_by
       WHERE s.date = ?1 AND s.status = 'active'
       GROUP BY s.id
       ORDER BY vote_count DESC, s.played ASC, s.created_at ASC
       LIMIT 1`,
    )
    .get(date) as SummaryRow | null;

  if (!topRow) return null;

  const totalRow = db
    .prepare("SELECT COUNT(*) AS total FROM songs WHERE date = ?1 AND status = 'active'")
    .get(date) as { total: number };

  const mostActiveRow = db
    .prepare(
      `SELECT COALESCE(u.alias_name, u.display_name) AS display_name, COUNT(*) AS song_count
       FROM songs s
       JOIN users u ON u.slack_id = s.added_by
       WHERE s.date = ?1 AND s.status = 'active'
       GROUP BY s.added_by
       ORDER BY song_count DESC
       LIMIT 1`,
    )
    .get(date) as ActiveUserRow | null;

  const voteLabel = topRow.vote_count === 1 ? "1 vote" : `${topRow.vote_count} votes`;
  const totalLabel = `${totalRow.total} songs`;

  return [
    "📊 *Today's Recap*",
    `🏆 Top song: *${topRow.title}* with ${voteLabel} (added by @${topRow.added_by_name})`,
    `🎵 ${totalLabel} played today`,
    mostActiveRow
      ? `👑 Most active: @${mostActiveRow.display_name} (${mostActiveRow.song_count} songs added)`
      : null,
  ]
    .filter(Boolean)
    .join("\n");
}

function runDailyReset(): void {
  const yesterday = yesterdayHCM();
  const today = todayHCM();

  // 1. Post daily summary for the day that just ended
  const summary = buildDailySummary(yesterday);
  if (summary) {
    void postToMusic(summary);
  }

  // 2. Archive yesterday's songs
  const rows = db
    .prepare(
      `SELECT s.id, s.youtube_id, s.title, s.thumbnail_url,
              COALESCE(u.alias_name, u.display_name) AS added_by_name,
              COUNT(v.user_id) AS vote_count,
              s.created_at, s.duration_seconds
       FROM songs s
       LEFT JOIN votes v ON v.song_id = s.id
       JOIN users u ON u.slack_id = s.added_by
       WHERE s.date = ?1 AND s.status = 'active'
       GROUP BY s.id
       ORDER BY vote_count DESC, s.played ASC, s.created_at ASC`,
    )
    .all(yesterday) as SnapshotRow[];

  db.prepare("INSERT OR REPLACE INTO history (date, snapshot) VALUES (?1, ?2)").run(
    yesterday,
    JSON.stringify(rows),
  );

  // 2b. Clear manual queue order for yesterday's songs
  db.prepare("UPDATE songs SET sort_position = NULL WHERE date = ?1").run(yesterday);

  console.log(`[Reset] Archived ${rows.length} songs for ${yesterday}`);
  broadcastQueueReset(today);

  // 3. Update streaks for yesterday and check achievements
  updateStreaks(yesterday);

  checkAchievements("daily_reset");

  // Weekly reset runs on Monday (ISO weekday 1)
  const nowHCM = new Date().toLocaleDateString("en-US", {
    timeZone: HCM_TIMEZONE,
    weekday: "short",
  });
  if (nowHCM === "Mon") {
    checkAchievements("weekly_reset");
  }

  // 4. Post reset announcement AFTER archive
  void postToMusic(
    "🌅 Good morning! Today's playlist has been reset.\nAdd your songs for today with /add [youtube-url] 🎵",
  );

  // 5. Clear now_playing_id state
  setAppState("now_playing_id", "");
  setOutsideScheduleAutoPlayEnabled(false);
}

export { runDailyReset as triggerManualReset };
