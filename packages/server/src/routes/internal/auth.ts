import {
  DEV_USER_SLACK_ID,
  SESSION_DURATION_MS,
  SESSION_RENEWAL_THRESHOLD_MS,
} from "@music-player/shared";
import { Hono } from "hono";
import { z } from "zod";
import {
  ADMIN_SLACK_ID,
  SLACK_CLIENT_ID,
  SLACK_CLIENT_SECRET,
  SLACK_REDIRECT_URI,
} from "../../lib/config.js";
import db from "../../lib/db.js";
import { isFeatureEnabled } from "../../lib/feature-flags.js";
import { validate } from "../../lib/validate.js";

const app = new Hono();

// ── Auth routes ──────────────────────────────────────────────────────

const authMeSchema = z.object({
  session_id: z.string().uuid(),
});

app.post("/me", async (c) => {
  const [data, error] = await validate(authMeSchema, c);
  if (error) return error;

  const now = new Date().toISOString();

  const row = db
    .prepare(
      `SELECT u.slack_id, COALESCE(u.alias_name, u.display_name) AS display_name, u.avatar_url, u.email, u.is_admin,
               u.avatar_style, u.avatar_seed, s.expires_at, s.is_demo
       FROM sessions s
       JOIN users u ON u.slack_id = s.user_id
       WHERE s.id = ?1 AND s.expires_at > ?2`,
    )
    .get(data.session_id, now) as {
    slack_id: string;
    display_name: string;
    avatar_url: string | null;
    email: string | null;
    is_admin: number;
    avatar_style: string | null;
    avatar_seed: string | null;
    expires_at: string;
    is_demo: number;
  } | null;

  if (!row) {
    return c.json({ success: false, error: "Unauthorized" }, 401);
  }

  // Session renewal: if expires within threshold, extend by session duration
  const expiresAt = new Date(row.expires_at);
  const renewalCutoff = new Date(Date.now() + SESSION_RENEWAL_THRESHOLD_MS);

  if (expiresAt < renewalCutoff) {
    const newExpiry = new Date(Date.now() + SESSION_DURATION_MS).toISOString();
    db.prepare("UPDATE sessions SET expires_at = ?1 WHERE id = ?2").run(newExpiry, data.session_id);
  }

  return c.json({
    success: true,
    data: {
      slack_id: row.slack_id,
      display_name: row.display_name,
      avatar_url: row.avatar_url,
      email: row.email,
      is_admin:
        row.is_demo === 1 ||
        row.is_admin === 1 ||
        (ADMIN_SLACK_ID !== "" && row.slack_id === ADMIN_SLACK_ID),
      is_demo: row.is_demo === 1,
      demo_mode_enabled: isFeatureEnabled("demo_mode"),
      avatar_style: row.avatar_style,
      avatar_seed: row.avatar_seed,
    },
  });
});

// ── Auth logout ──────────────────────────────────────────────────────

const authLogoutSchema = z.object({
  session_id: z.string().uuid(),
});

app.post("/logout", async (c) => {
  const [data, error] = await validate(authLogoutSchema, c);
  if (error) return error;

  db.prepare("DELETE FROM sessions WHERE id = ?").run(data.session_id);

  return c.json({ success: true });
});

// ── Auth exchange (OAuth code → session) ─────────────────────────────

const authExchangeSchema = z.object({
  code: z.string().min(1, "code is required"),
});

app.post("/exchange", async (c) => {
  const [data, error] = await validate(authExchangeSchema, c);
  if (error) return error;

  const tokenRes = await fetch("https://slack.com/api/oauth.v2.access", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: SLACK_CLIENT_ID,
      client_secret: SLACK_CLIENT_SECRET,
      code: data.code,
      redirect_uri: SLACK_REDIRECT_URI,
    }),
  });

  const tokenData = (await tokenRes.json()) as {
    ok: boolean;
    authed_user?: { id: string; access_token: string };
    error?: string;
  };

  if (!tokenData.ok || !tokenData.authed_user) {
    return c.json(
      { success: false, error: `Slack OAuth error: ${tokenData.error ?? "unknown"}` },
      400,
    );
  }

  const identityRes = await fetch("https://slack.com/api/users.identity", {
    headers: { Authorization: `Bearer ${tokenData.authed_user.access_token}` },
  });

  const identityData = (await identityRes.json()) as {
    ok: boolean;
    user?: { id: string; name: string; email: string; image_192?: string };
    error?: string;
  };

  if (!identityData.ok || !identityData.user) {
    return c.json(
      { success: false, error: `Slack identity error: ${identityData.error ?? "unknown"}` },
      400,
    );
  }

  const slackUser = identityData.user;
  const isAdmin = ADMIN_SLACK_ID !== "" && slackUser.id === ADMIN_SLACK_ID ? 1 : 0;

  db.prepare(
    `INSERT INTO users (slack_id, display_name, avatar_url, email, is_admin)
     VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT(slack_id) DO UPDATE SET
       display_name = excluded.display_name,
       avatar_url   = excluded.avatar_url,
       email        = excluded.email,
       is_admin     = CASE WHEN excluded.is_admin = 1 THEN 1 ELSE users.is_admin END`,
  ).run(slackUser.id, slackUser.name, slackUser.image_192 ?? null, slackUser.email, isAdmin);

  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(new Date().toISOString());

  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS).toISOString();

  db.prepare("INSERT INTO sessions (id, user_id, expires_at) VALUES (?1, ?2, ?3)").run(
    sessionId,
    slackUser.id,
    expiresAt,
  );

  return c.json({ success: true, data: { session_id: sessionId } });
});

// ── Dev-only login bypass ─────────────────────────────────────────────
// Only available in development mode for local testing without Slack
app.post("/dev-login", (c): Response => {
  const DEV_USER = {
    slack_id: DEV_USER_SLACK_ID,
    display_name: "Dev User",
    avatar_url: null as string | null,
    email: "dev@localhost",
  };

  db.prepare(
    `INSERT INTO users (slack_id, display_name, avatar_url, email, is_admin)
     VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT(slack_id) DO UPDATE SET
       display_name = excluded.display_name,
       avatar_url   = excluded.avatar_url,
       email        = excluded.email`,
  ).run(DEV_USER.slack_id, DEV_USER.display_name, DEV_USER.avatar_url, DEV_USER.email, 1);

  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(new Date().toISOString());

  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS).toISOString();

  db.prepare("INSERT INTO sessions (id, user_id, expires_at) VALUES (?1, ?2, ?3)").run(
    sessionId,
    DEV_USER.slack_id,
    expiresAt,
  );

  return c.json({ success: true, data: { session_id: sessionId } });
});

export { app as authRoutes };
