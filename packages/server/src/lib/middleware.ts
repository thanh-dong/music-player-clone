import type { Context, Next } from "hono";
import { ADMIN_SLACK_ID } from "./config.js";
import { prodDb, runWithDb } from "./db.js";
import { getDemoDb } from "./demo-db.js";

export interface AuthenticatedUser {
  slack_id: string;
  display_name: string;
  avatar_url: string | null;
  email: string | null;
  is_admin: boolean;
  avatar_style: string | null;
  avatar_seed: string | null;
}

export interface AuthEnv {
  Variables: {
    user: AuthenticatedUser;
    body: unknown;
  };
}

/** @deprecated Use AuthEnv */
export type AdminEnv = AuthEnv;

export async function authMiddleware(
  c: Context<AuthEnv>,
  next: Next,
): Promise<Response | undefined> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: "Invalid JSON body" }, 400);
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("session_id" in body) ||
    typeof (body as Record<string, unknown>).session_id !== "string"
  ) {
    return c.json({ success: false, error: "Missing or invalid session_id" }, 400);
  }

  const sessionId = (body as Record<string, unknown>).session_id as string;
  const now = new Date().toISOString();

  const row = prodDb
    .prepare(
      `SELECT u.slack_id, COALESCE(u.alias_name, u.display_name) AS display_name, u.avatar_url, u.email, u.is_admin, u.avatar_style, u.avatar_seed
       FROM sessions s
       JOIN users u ON u.slack_id = s.user_id
       WHERE s.id = ?1 AND s.expires_at > ?2`,
    )
    .get(sessionId, now) as {
    slack_id: string;
    display_name: string;
    avatar_url: string | null;
    email: string | null;
    is_admin: number;
    avatar_style: string | null;
    avatar_seed: string | null;
  } | null;

  if (!row) {
    return c.json({ success: false, error: "Unauthorized" }, 401);
  }

  const user: AuthenticatedUser = {
    slack_id: row.slack_id,
    display_name: row.display_name,
    avatar_url: row.avatar_url,
    email: row.email,
    is_admin: row.is_admin === 1 || (ADMIN_SLACK_ID !== "" && row.slack_id === ADMIN_SLACK_ID),
    avatar_style: row.avatar_style,
    avatar_seed: row.avatar_seed,
  };

  c.set("user", user);
  c.set("body", body);

  // Check demo mode — skip wrapping for demo control routes
  const path = c.req.path;
  if (!path.startsWith("/internal/demo/")) {
    const demoRow = prodDb.prepare("SELECT is_demo FROM sessions WHERE id = ?1").get(sessionId) as {
      is_demo: number;
    } | null;

    if (demoRow?.is_demo === 1) {
      user.is_admin = true;
      const demoDatabase = getDemoDb();
      await runWithDb(demoDatabase, () => next());
      return;
    }
  }

  await next();
}

export async function adminMiddleware(
  c: Context<AuthEnv>,
  next: Next,
): Promise<Response | undefined> {
  const user = c.get("user");

  if (!user) {
    return c.json({ success: false, error: "Unauthorized" }, 401);
  }

  if (!user.is_admin) {
    return c.json({ success: false, error: "Forbidden" }, 403);
  }

  await next();
}
