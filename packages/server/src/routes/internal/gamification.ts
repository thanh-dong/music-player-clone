import type {
  AchievementCount,
  AchievementType,
  DashboardStats,
  LeaderboardAchievementCard,
  LeaderboardRanking,
} from "@music-player/shared";
import { ACHIEVEMENT_META, LEADERBOARD_TOP_N } from "@music-player/shared";
import { Hono } from "hono";
import { z } from "zod";
import { checkAchievements } from "../../lib/achievements.js";
import db from "../../lib/db.js";
import type { AdminEnv } from "../../lib/middleware.js";
import { authMiddleware } from "../../lib/middleware.js";
import { getDailySongLimit } from "../../lib/slack-notify.js";
import { todayHCM } from "../../lib/time.js";
import { validate } from "../../lib/validate.js";
import { historyRoutes } from "./history.js";
import { skipsRoutes } from "./skips.js";

const app = new Hono<AdminEnv>();

// ── Sub-app mounts ────────────────────────────────────────────────────

app.route("/skips", skipsRoutes);
app.route("/history", historyRoutes);

// ── Dashboard stats ───────────────────────────────────────────────────

app.use("/dashboard/stats", authMiddleware);

app.post("/dashboard/stats", async (c): Promise<Response> => {
  const user = c.get("user");
  const today = todayHCM();

  // Use authenticated user_id for user-specific stats
  const userId = user.slack_id;

  const songsRow = db
    .prepare(`SELECT COUNT(*) AS count FROM songs WHERE date = ?1 AND status = 'active'`)
    .get(today) as { count: number };

  const votesRow = db
    .prepare(
      `SELECT COUNT(*) AS count FROM votes v
       JOIN songs s ON s.id = v.song_id
       WHERE s.date = ?1 AND s.status = 'active'`,
    )
    .get(today) as { count: number };

  const userSongsRow = userId
    ? (db
        .prepare(
          `SELECT COUNT(*) AS count FROM songs WHERE date = ?1 AND added_by = ?2 AND (status = 'active' OR (status = 'removed' AND played = 1))`,
        )
        .get(today, userId) as { count: number })
    : { count: 0 };

  const activeUsersRow = db
    .prepare(
      `SELECT COUNT(DISTINCT slack_id) AS count FROM (
         SELECT added_by AS slack_id FROM songs WHERE date = ?1 AND status = 'active'
         UNION
         SELECT v.user_id AS slack_id FROM votes v
         JOIN songs s ON s.id = v.song_id
         WHERE s.date = ?1 AND s.status = 'active'
       )`,
    )
    .get(today) as { count: number };

  const userStreakRow = userId
    ? (db.prepare(`SELECT streak_days FROM users WHERE slack_id = ?1`).get(userId) as {
        streak_days: number;
      } | null)
    : null;

  const stats: DashboardStats = {
    songs_today: songsRow.count,
    total_votes: votesRow.count,
    user_songs_today: userSongsRow.count,
    user_song_limit: user.is_admin ? 0 : getDailySongLimit(),
    active_users: activeUsersRow.count,
    queue_length: songsRow.count,
    user_streak_days: userStreakRow?.streak_days ?? 0,
    replay_count: 0,
  };

  return c.json({ success: true, data: stats });
});

// ── Achievement routes ────────────────────────────────────────────────

const achievementCheckSchema = z
  .object({
    trigger: z.enum(["song_submitted", "daily_reset", "weekly_reset"]),
    user_id: z.string().optional(),
  })
  .refine((d) => d.trigger !== "song_submitted" || d.user_id !== undefined, {
    message: "user_id is required for song_submitted trigger",
  });

app.post("/achievements/check", async (c): Promise<Response> => {
  const [data, error] = await validate(achievementCheckSchema, c);
  if (error) return error;

  const awarded = checkAchievements(data.trigger, data.user_id);
  return c.json({ success: true, data: { awarded } });
});

const achievementUserSchema = z.object({
  user_id: z.string().min(1, "user_id is required"),
});

app.post("/achievements/user", async (c): Promise<Response> => {
  const [data, error] = await validate(achievementUserSchema, c);
  if (error) return error;

  const rows = db
    .prepare(
      `SELECT type, COUNT(*) as count, MAX(earned_at) as last_earned_at
       FROM achievements
       WHERE user_id = ?1
       GROUP BY type
       ORDER BY last_earned_at DESC`,
    )
    .all(data.user_id) as Array<{ type: string; count: number; last_earned_at: string }>;

  const counts: AchievementCount[] = rows.map((r) => ({
    type: r.type as AchievementCount["type"],
    count: r.count,
    last_earned_at: r.last_earned_at,
  }));

  return c.json({ success: true, data: { counts } });
});

// ── Leaderboard routes ──────────────────────────────────────────────

const leaderboardRankingsSchema = z.object({
  period: z.enum(["week", "month", "all"]),
});

app.use("/leaderboard/rankings", authMiddleware);

app.post("/leaderboard/rankings", async (c): Promise<Response> => {
  const [data, error] = await validate(leaderboardRankingsSchema, c);
  if (error) return error;

  type RankingRow = {
    slack_id: string;
    display_name: string;
    avatar_url: string | null;
    avatar_style: string | null;
    avatar_seed: string | null;
    points: number;
    streak_days: number;
    latest_achievement: string | null;
  };

  let rows: RankingRow[];

  if (data.period === "all") {
    rows = db
      .prepare(
        `SELECT
           u.slack_id, COALESCE(u.alias_name, u.display_name) AS display_name, u.avatar_url, u.avatar_style, u.avatar_seed, u.points, u.streak_days,
           (SELECT a.type FROM achievements a WHERE a.user_id = u.slack_id
            ORDER BY a.earned_at DESC LIMIT 1) AS latest_achievement
         FROM users u
         WHERE u.points > 0
         ORDER BY u.points DESC
         LIMIT ?1`,
      )
      .all(LEADERBOARD_TOP_N) as RankingRow[];
  } else {
    const today = todayHCM();

    if (data.period === "week") {
      rows = db
        .prepare(
          `SELECT
             u.slack_id, COALESCE(u.alias_name, u.display_name) AS display_name, u.avatar_url, u.avatar_style, u.avatar_seed, u.streak_days,
             SUM(pe.delta) AS points,
             (SELECT a.type FROM achievements a WHERE a.user_id = u.slack_id
              ORDER BY a.earned_at DESC LIMIT 1) AS latest_achievement
           FROM point_events pe
           JOIN users u ON u.slack_id = pe.user_id
           WHERE pe.created_at >= date(?1, 'weekday 1', '-7 days')
             AND pe.delta > 0
           GROUP BY pe.user_id
           ORDER BY points DESC
           LIMIT ?2`,
        )
        .all(today, LEADERBOARD_TOP_N) as RankingRow[];
    } else {
      rows = db
        .prepare(
          `SELECT
             u.slack_id, COALESCE(u.alias_name, u.display_name) AS display_name, u.avatar_url, u.avatar_style, u.avatar_seed, u.streak_days,
             SUM(pe.delta) AS points,
             (SELECT a.type FROM achievements a WHERE a.user_id = u.slack_id
              ORDER BY a.earned_at DESC LIMIT 1) AS latest_achievement
           FROM point_events pe
           JOIN users u ON u.slack_id = pe.user_id
           WHERE pe.created_at >= date(?1, 'start of month')
             AND pe.delta > 0
           GROUP BY pe.user_id
           ORDER BY points DESC
           LIMIT ?2`,
        )
        .all(today, LEADERBOARD_TOP_N) as RankingRow[];
    }
  }

  const rankings: LeaderboardRanking[] = rows.map((row, index) => ({
    rank: index + 1,
    slack_id: row.slack_id,
    display_name: row.display_name,
    avatar_url: row.avatar_url,
    avatar_style: row.avatar_style,
    avatar_seed: row.avatar_seed,
    points: row.points,
    streak_days: row.streak_days,
    latest_achievement: row.latest_achievement as LeaderboardRanking["latest_achievement"],
  }));

  return c.json({ success: true, data: rankings });
});

app.use("/leaderboard/achievements", authMiddleware);

app.post("/leaderboard/achievements", (c): Response => {
  type LatestRow = {
    type: string;
    display_name: string;
    avatar_url: string | null;
    earned_at: string;
  };

  const latestRows = db
    .prepare(
      `SELECT a.type, COALESCE(u.alias_name, u.display_name) AS display_name, u.avatar_url, a.earned_at
       FROM achievements a
       JOIN users u ON u.slack_id = a.user_id
       WHERE a.id IN (
         SELECT MAX(a2.id) FROM achievements a2 GROUP BY a2.type
       )`,
    )
    .all() as LatestRow[];

  const latestByType = new Map(latestRows.map((r) => [r.type, r]));

  const achievementTypes: AchievementType[] = [
    "dj_of_week",
    "crowd_pleaser",
    "early_bird",
    "streak_keeper",
    "genre_master",
    "hot_streak",
    "comeback_kid",
  ];

  const cards: LeaderboardAchievementCard[] = achievementTypes.map((type) => {
    const meta = ACHIEVEMENT_META[type];
    const latest = latestByType.get(type);
    return {
      type,
      name: meta.name,
      description: meta.description,
      icon: meta.icon,
      color: meta.color,
      icon_bg: meta.iconBg,
      latest_user: latest
        ? {
            display_name: latest.display_name,
            avatar_url: latest.avatar_url,
            earned_at: latest.earned_at,
          }
        : null,
    };
  });

  return c.json({ success: true, data: cards });
});

export { app as gamificationRoutes };
