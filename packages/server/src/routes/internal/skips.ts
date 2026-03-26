import { Hono } from "hono";
import { z } from "zod";
import db from "../../lib/db.js";
import { isFeatureEnabled } from "../../lib/feature-flags.js";
import type { AdminEnv } from "../../lib/middleware.js";
import { authMiddleware } from "../../lib/middleware.js";
import { isoWeekHCM, todayHCM } from "../../lib/time.js";
import { validateBody } from "../../lib/validate.js";

const app = new Hono<AdminEnv>();

const skipUseSchema = z.object({
  session_id: z.string().uuid(),
  song_id: z.number().int().positive(),
});

app.post("/use", authMiddleware, (c): Response => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(skipUseSchema, body, c);
  if (error) return error;

  const today = todayHCM();
  const isoWeek = isoWeekHCM();

  // Verify song exists, is active, and belongs to today
  const song = db
    .prepare(`SELECT id FROM songs WHERE id = ?1 AND date = ?2 AND status = 'active'`)
    .get(data.song_id, today) as { id: number } | null;

  if (!song) {
    return c.json({ success: false, error: "Song not found or not active today" }, 404);
  }

  // Check if skip already used this week
  const existing = db
    .prepare(`SELECT song_id FROM skips WHERE user_id = ?1 AND iso_week = ?2`)
    .get(user.slack_id, isoWeek) as { song_id: number } | null;

  if (existing) {
    return c.json({ success: false, error: "Skip already used this week" }, 409);
  }

  db.prepare(`INSERT INTO skips (song_id, user_id, iso_week) VALUES (?1, ?2, ?3)`).run(
    data.song_id,
    user.slack_id,
    isoWeek,
  );

  return c.json({ success: true, data: { skips_remaining: 0 } });
});

const skipStatusSchema = z.object({
  session_id: z.string().uuid(),
});

app.post("/status", authMiddleware, (c): Response => {
  const user = c.get("user");
  const body = c.get("body");
  const [, error] = validateBody(skipStatusSchema, body, c);
  if (error) return error;

  const isoWeek = isoWeekHCM();
  const featureEnabled = isFeatureEnabled("lucky_skip");

  const row = db
    .prepare(`SELECT song_id FROM skips WHERE user_id = ?1 AND iso_week = ?2`)
    .get(user.slack_id, isoWeek) as { song_id: number } | null;

  if (row) {
    return c.json({
      success: true,
      data: {
        used: true,
        iso_week: isoWeek,
        skip_song_id: row.song_id,
        feature_enabled: featureEnabled,
      },
    });
  }

  return c.json({
    success: true,
    data: { used: false, iso_week: isoWeek, feature_enabled: featureEnabled },
  });
});

export { app as skipsRoutes };
