import { FEATURE_REQUEST_DESCRIPTION_MAX, FEATURE_REQUEST_TITLE_MAX } from "@music-player/shared";
import { Hono } from "hono";
import { z } from "zod";
import { broadcastFeatureRequestsUpdated, getFeatureRequests } from "../../lib/broadcast.js";
import db from "../../lib/db.js";
import type { AdminEnv } from "../../lib/middleware.js";
import { adminMiddleware, authMiddleware } from "../../lib/middleware.js";
import { validateBody } from "../../lib/validate.js";

const app = new Hono<AdminEnv>();

app.use("/*", authMiddleware);

// ── Schemas ───────────────────────────────────────────────────────────

const listSchema = z.object({
  session_id: z.string(),
});

const getSchema = z.object({
  session_id: z.string(),
  id: z.number().int().positive(),
});

const createSchema = z.object({
  session_id: z.string(),
  title: z.string().min(1).max(FEATURE_REQUEST_TITLE_MAX),
  description: z.string().min(1).max(FEATURE_REQUEST_DESCRIPTION_MAX),
});

const voteSchema = z.object({
  session_id: z.string(),
  request_id: z.number().int().positive(),
});

const updateSchema = z.object({
  session_id: z.string(),
  id: z.number().int().positive(),
  title: z.string().min(1).max(FEATURE_REQUEST_TITLE_MAX),
  description: z.string().min(1).max(FEATURE_REQUEST_DESCRIPTION_MAX),
});

const deleteSchema = z.object({
  session_id: z.string(),
  id: z.number().int().positive(),
});

const setStatusSchema = z.object({
  session_id: z.string(),
  id: z.number().int().positive(),
  status: z.enum(["open", "in_progress", "done", "declined"]),
});

// ── Routes ────────────────────────────────────────────────────────────

app.post("/list", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [, error] = validateBody(listSchema, body, c);
  if (error) return error;

  const requests = getFeatureRequests(user.slack_id);
  return c.json({ success: true, data: requests });
});

app.post("/get", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(getSchema, body, c);
  if (error) return error;

  const requests = getFeatureRequests(user.slack_id);
  const request = requests.find((r) => r.id === data.id);

  if (!request) {
    return c.json({ success: false, error: "Feature request not found" }, 404);
  }

  return c.json({ success: true, data: request });
});

app.post("/create", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(createSchema, body, c);
  if (error) return error;

  const row = db
    .prepare(
      `INSERT INTO feature_requests (title, description, submitted_by)
       VALUES (?1, ?2, ?3)
       RETURNING id, title, description, submitted_by, status, created_at, updated_at`,
    )
    .get(data.title, data.description, user.slack_id) as {
    id: number;
    title: string;
    description: string;
    submitted_by: string;
    status: string;
    created_at: string;
    updated_at: string;
  };

  db.prepare(`INSERT INTO feature_request_votes (request_id, user_id) VALUES (?1, ?2)`).run(
    row.id,
    user.slack_id,
  );

  broadcastFeatureRequestsUpdated(getFeatureRequests(user.slack_id));

  return c.json({ success: true, data: row });
});

app.post("/vote", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(voteSchema, body, c);
  if (error) return error;

  const request = db
    .prepare(`SELECT id, submitted_by FROM feature_requests WHERE id = ?1`)
    .get(data.request_id) as { id: number; submitted_by: string } | null;

  if (!request) {
    return c.json({ success: false, error: "Feature request not found" }, 404);
  }

  if (request.submitted_by === user.slack_id) {
    return c.json({ success: false, error: "Cannot vote on your own request" }, 403);
  }

  const existing = db
    .prepare(`SELECT 1 FROM feature_request_votes WHERE request_id = ?1 AND user_id = ?2`)
    .get(data.request_id, user.slack_id);

  if (existing) {
    db.prepare(`DELETE FROM feature_request_votes WHERE request_id = ?1 AND user_id = ?2`).run(
      data.request_id,
      user.slack_id,
    );
  } else {
    db.prepare(`INSERT INTO feature_request_votes (request_id, user_id) VALUES (?1, ?2)`).run(
      data.request_id,
      user.slack_id,
    );
  }

  const voteRow = db
    .prepare(`SELECT COUNT(*) as count FROM feature_request_votes WHERE request_id = ?1`)
    .get(data.request_id) as { count: number };

  broadcastFeatureRequestsUpdated(getFeatureRequests(user.slack_id));

  return c.json({
    success: true,
    data: { voted: !existing, vote_count: voteRow.count },
  });
});

app.post("/update", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(updateSchema, body, c);
  if (error) return error;

  const request = db
    .prepare(`SELECT id, submitted_by FROM feature_requests WHERE id = ?1`)
    .get(data.id) as { id: number; submitted_by: string } | null;

  if (!request) {
    return c.json({ success: false, error: "Feature request not found" }, 404);
  }

  if (request.submitted_by !== user.slack_id && !user.is_admin) {
    return c.json({ success: false, error: "Forbidden" }, 403);
  }

  db.prepare(
    `UPDATE feature_requests
     SET title = ?1, description = ?2, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ?3`,
  ).run(data.title, data.description, data.id);

  broadcastFeatureRequestsUpdated(getFeatureRequests(user.slack_id));

  return c.json({ success: true, data: { id: data.id } });
});

app.post("/delete", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(deleteSchema, body, c);
  if (error) return error;

  const request = db
    .prepare(`SELECT id, submitted_by FROM feature_requests WHERE id = ?1`)
    .get(data.id) as { id: number; submitted_by: string } | null;

  if (!request) {
    return c.json({ success: false, error: "Feature request not found" }, 404);
  }

  if (request.submitted_by !== user.slack_id && !user.is_admin) {
    return c.json({ success: false, error: "Forbidden" }, 403);
  }

  db.prepare(`DELETE FROM feature_requests WHERE id = ?1`).run(data.id);

  broadcastFeatureRequestsUpdated(getFeatureRequests(user.slack_id));

  return c.json({ success: true, data: { id: data.id } });
});

app.post("/set-status", adminMiddleware, (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(setStatusSchema, body, c);
  if (error) return error;

  const request = db.prepare(`SELECT id FROM feature_requests WHERE id = ?1`).get(data.id) as {
    id: number;
  } | null;

  if (!request) {
    return c.json({ success: false, error: "Feature request not found" }, 404);
  }

  db.prepare(
    `UPDATE feature_requests
     SET status = ?1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ?2`,
  ).run(data.status, data.id);

  broadcastFeatureRequestsUpdated(getFeatureRequests(user.slack_id));

  return c.json({ success: true, data: { id: data.id, status: data.status } });
});

export { app as featureRequestsRoutes };
