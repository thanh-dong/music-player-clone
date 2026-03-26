import { Hono } from "hono";
import { prodDb } from "../lib/db.js";
import { resetAndSeedDemoDb } from "../lib/demo-db.js";
import { isFeatureEnabled } from "../lib/feature-flags.js";
import type { AdminEnv } from "../lib/middleware.js";
import { authMiddleware } from "../lib/middleware.js";

const app = new Hono<AdminEnv>();

app.use("*", authMiddleware);

app.post("/start", (c): Response => {
  if (!isFeatureEnabled("demo_mode")) {
    return c.json({ success: false, error: "Demo mode is disabled" }, 403);
  }

  const user = c.get("user");
  const body = c.get("body") as { session_id: string };

  resetAndSeedDemoDb(user.slack_id, user.display_name, user.avatar_url);

  prodDb.prepare("UPDATE sessions SET is_demo = 1 WHERE id = ?1").run(body.session_id);

  return c.json({
    success: true,
    data: { is_demo: true },
  });
});

app.post("/stop", (c): Response => {
  const body = c.get("body") as { session_id: string };

  prodDb.prepare("UPDATE sessions SET is_demo = 0 WHERE id = ?1").run(body.session_id);

  return c.json({
    success: true,
    data: { is_demo: false },
  });
});

export { app as demoRoutes };
