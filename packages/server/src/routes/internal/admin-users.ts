import type { AppSettings } from "@music-player/shared";
import { Hono } from "hono";
import { z } from "zod";
import { broadcastUsersUpdated } from "../../lib/broadcast.js";
import { ADMIN_SLACK_ID } from "../../lib/config.js";
import db from "../../lib/db.js";
import type { AdminEnv } from "../../lib/middleware.js";
import {
  getDailySongLimit,
  getFlagThreshold,
  getMaxSongDuration,
  setAppState,
} from "../../lib/slack-notify.js";
import { validate, validateBody } from "../../lib/validate.js";

const app = new Hono<AdminEnv>();

// ── Admin users routes ───────────────────────────────────────────────

app.post("/users/list", (c) => {
  const rows = db
    .prepare(
      `SELECT slack_id, COALESCE(alias_name, display_name) AS display_name, avatar_url, email, is_admin
        FROM users
        ORDER BY COALESCE(alias_name, display_name) ASC`,
    )
    .all() as Array<{
    slack_id: string;
    display_name: string;
    avatar_url: string | null;
    email: string | null;
    is_admin: number;
  }>;

  const users = rows.map((row) => ({
    slack_id: row.slack_id,
    display_name: row.display_name,
    avatar_url: row.avatar_url,
    email: row.email,
    is_admin: row.is_admin === 1 || (ADMIN_SLACK_ID !== "" && row.slack_id === ADMIN_SLACK_ID),
  }));

  return c.json({ success: true, data: users });
});

const setAdminSchema = z.object({
  target_slack_id: z.string().min(1, "target_slack_id is required"),
  is_admin: z.boolean(),
});

app.post("/users/set-admin", (c) => {
  const body = c.get("body");
  const [data, error] = validateBody(setAdminSchema, body, c);
  if (error) return error;

  if (ADMIN_SLACK_ID !== "" && data.target_slack_id === ADMIN_SLACK_ID) {
    return c.json({ success: false, error: "Cannot modify super admin" }, 403);
  }

  const targetUser = db
    .prepare("SELECT slack_id FROM users WHERE slack_id = ?1")
    .get(data.target_slack_id) as { slack_id: string } | null;

  if (!targetUser) {
    return c.json({ success: false, error: "User not found" }, 404);
  }

  db.prepare("UPDATE users SET is_admin = ?1 WHERE slack_id = ?2").run(
    data.is_admin ? 1 : 0,
    data.target_slack_id,
  );

  broadcastUsersUpdated();

  return c.json({
    success: true,
    data: { slack_id: data.target_slack_id, is_admin: data.is_admin },
  });
});

// ── Admin settings routes ────────────────────────────────────────────

const updateSettingsSchema = z.object({
  daily_song_limit: z.number().int().min(0).max(100),
  flag_threshold: z.number().int().min(1).max(50),
  max_song_duration: z.number().int().min(0).max(21600), // max 6 hours in seconds
});

app.post("/settings", (c) => {
  const result: AppSettings = {
    daily_song_limit: getDailySongLimit(),
    flag_threshold: getFlagThreshold(),
    max_song_duration: getMaxSongDuration(),
  };
  return c.json({ success: true, data: result });
});

app.post("/settings/update", async (c): Promise<Response> => {
  const [body, err] = await validate(updateSettingsSchema, c);
  if (err !== null) return err;
  setAppState("daily_song_limit", String(body.daily_song_limit));
  setAppState("flag_threshold", String(body.flag_threshold));
  setAppState("max_song_duration", String(body.max_song_duration));
  const result: AppSettings = {
    daily_song_limit: body.daily_song_limit,
    flag_threshold: body.flag_threshold,
    max_song_duration: body.max_song_duration,
  };
  return c.json({ success: true, data: result });
});

export { app as adminUsersRoutes };
