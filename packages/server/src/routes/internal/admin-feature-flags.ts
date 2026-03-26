import type { FeatureFlag } from "@music-player/shared";
import { Hono } from "hono";
import { z } from "zod";
import db from "../../lib/db.js";
import type { AdminEnv } from "../../lib/middleware.js";
import { validateBody } from "../../lib/validate.js";

const app = new Hono<AdminEnv>();

const toggleSchema = z.object({
  key: z.string().min(1),
  enabled: z.boolean(),
});

// ── List all feature flags ───────────────────────────────────────────

app.post("/list", (c): Response => {
  const rows = db
    .prepare("SELECT key, enabled, label, description FROM feature_flags ORDER BY key ASC")
    .all() as Array<{ key: string; enabled: number; label: string; description: string }>;

  const flags: FeatureFlag[] = rows.map((row) => ({
    key: row.key,
    enabled: row.enabled === 1,
    label: row.label,
    description: row.description,
  }));

  return c.json({ success: true, data: flags });
});

// ── Toggle a feature flag ────────────────────────────────────────────

app.post("/toggle", (c): Response => {
  const body = c.get("body");
  const [data, error] = validateBody(toggleSchema, body, c);
  if (error) return error;

  const existing = db.prepare("SELECT key FROM feature_flags WHERE key = ?1").get(data.key) as {
    key: string;
  } | null;

  if (!existing) {
    return c.json({ success: false, error: "Feature flag not found" }, 404);
  }

  db.prepare("UPDATE feature_flags SET enabled = ?1 WHERE key = ?2").run(
    data.enabled ? 1 : 0,
    data.key,
  );

  const updated = db
    .prepare("SELECT key, enabled, label, description FROM feature_flags WHERE key = ?1")
    .get(data.key) as { key: string; enabled: number; label: string; description: string };

  const flag: FeatureFlag = {
    key: updated.key,
    enabled: updated.enabled === 1,
    label: updated.label,
    description: updated.description,
  };

  return c.json({ success: true, data: flag });
});

export { app as adminFeatureFlagsRoutes };
