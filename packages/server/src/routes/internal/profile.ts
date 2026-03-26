import type { AliasUpdateResult } from "@music-player/shared";
import { ALIAS_MAX_LENGTH, ALIAS_MIN_LENGTH } from "@music-player/shared";
import { Hono } from "hono";
import { z } from "zod";
import db from "../../lib/db.js";
import { updateListenerIdentity } from "../../lib/listener-tracking.js";
import type { AuthEnv } from "../../lib/middleware.js";
import { authMiddleware } from "../../lib/middleware.js";
import { validateBody } from "../../lib/validate.js";

const app = new Hono<AuthEnv>();

app.use("/*", authMiddleware);

const updateAliasSchema = z.object({
  session_id: z.string(),
  alias_name: z
    .string()
    .transform((value) => value.trim())
    .refine(
      (value) =>
        value.length === 0 ||
        (value.length >= ALIAS_MIN_LENGTH && value.length <= ALIAS_MAX_LENGTH),
      {
        message: `Alias must be ${ALIAS_MIN_LENGTH}-${ALIAS_MAX_LENGTH} characters or empty to clear`,
      },
    ),
  avatar_style: z.string().nullable(),
  avatar_seed: z.string().nullable().default(null),
});

app.post("/alias", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(updateAliasSchema, body, c);
  if (error) return error;

  const aliasName = data.alias_name === "" ? null : data.alias_name;

  // Clear seed when resetting to Slack avatar (avatar_style null)
  const seedToSave: string | null = data.avatar_style === null ? null : (data.avatar_seed ?? null);

  db.prepare(
    "UPDATE users SET alias_name = ?1, avatar_style = ?2, avatar_seed = ?3 WHERE slack_id = ?4",
  ).run(aliasName, data.avatar_style, seedToSave, user.slack_id);

  const row = db
    .prepare(
      `SELECT alias_name,
              COALESCE(alias_name, display_name) AS display_name,
              avatar_style,
              avatar_seed
       FROM users
       WHERE slack_id = ?1`,
    )
    .get(user.slack_id) as {
    alias_name: string | null;
    display_name: string;
    avatar_style: string | null;
    avatar_seed: string | null;
  } | null;

  if (!row) {
    return c.json({ success: false, error: "User not found" }, 404);
  }

  const result: AliasUpdateResult = {
    alias_name: row.alias_name,
    display_name: row.display_name,
    avatar_style: row.avatar_style,
    avatar_seed: row.avatar_seed,
  };

  updateListenerIdentity(user.slack_id, row.display_name, row.avatar_style, row.avatar_seed);

  return c.json({ success: true, data: result });
});

export { app as profileRoutes };
