import type { PlaybackScheduleConfig } from "@music-player/shared";
import { HCM_TIMEZONE } from "@music-player/shared";
import { Hono } from "hono";
import { z } from "zod";
import db from "../../lib/db.js";
import type { AdminEnv } from "../../lib/middleware.js";
import {
  cancelPlaybackSchedule,
  schedulePlaybackWindows,
  validateWindows,
} from "../../lib/playback-schedule.js";
import { getAppState, setAppState } from "../../lib/slack-notify.js";
import { validateBody } from "../../lib/validate.js";

const app = new Hono<AdminEnv>();

// ── Helpers ──────────────────────────────────────────────────────────────────

function getScheduleConfig(): PlaybackScheduleConfig {
  const windows = db
    .prepare(
      "SELECT id, start_time, end_time, sort_order FROM playback_windows ORDER BY sort_order ASC, start_time ASC",
    )
    .all() as PlaybackScheduleConfig["windows"];

  return {
    enabled: getAppState("schedule_enabled") === "true",
    timezone: getAppState("schedule_timezone") ?? HCM_TIMEZONE,
    finish_current_song: getAppState("schedule_finish_current_song") !== "false",
    windows,
  };
}

// ── GET /admin/schedule ───────────────────────────────────────────────────────

app.post("/schedule", (c): Response => {
  return c.json({ success: true, data: getScheduleConfig() });
});

// ── PUT /admin/schedule/config ────────────────────────────────────────────────

const updateConfigSchema = z.object({
  session_id: z.string(),
  enabled: z.boolean().optional(),
  timezone: z.string().optional(),
  finish_current_song: z.boolean().optional(),
});

app.post("/schedule/config", (c): Response => {
  const body = c.get("body");
  const [data, error] = validateBody(updateConfigSchema, body, c);
  if (error) return error;

  if (data.enabled !== undefined) {
    setAppState("schedule_enabled", data.enabled ? "true" : "false");
  }
  if (data.timezone !== undefined) {
    setAppState("schedule_timezone", data.timezone);
  }
  if (data.finish_current_song !== undefined) {
    setAppState("schedule_finish_current_song", data.finish_current_song ? "true" : "false");
  }

  // Re-arm or cancel timers
  if (getAppState("schedule_enabled") === "true") {
    schedulePlaybackWindows();
  } else {
    cancelPlaybackSchedule();
  }

  return c.json({ success: true, data: getScheduleConfig() });
});

// ── POST /admin/schedule/windows ──────────────────────────────────────────────

const addWindowSchema = z.object({
  session_id: z.string(),
  start_time: z.string().regex(/^\d{2}:\d{2}$/, "start_time must be HH:MM format"),
  end_time: z.string().regex(/^\d{2}:\d{2}$/, "end_time must be HH:MM format"),
});

app.post("/schedule/windows", (c): Response => {
  const body = c.get("body");
  const [data, error] = validateBody(addWindowSchema, body, c);
  if (error) return error;

  // Load existing windows + new one for validation
  type WindowRow = { start_time: string; end_time: string };
  const existing = db
    .prepare("SELECT start_time, end_time FROM playback_windows")
    .all() as WindowRow[];

  const allWindows = [...existing, { start_time: data.start_time, end_time: data.end_time }];
  const validationError = validateWindows(allWindows);
  if (validationError) {
    return c.json({ success: false, error: validationError }, 400);
  }

  const maxOrder = db
    .prepare("SELECT COALESCE(MAX(sort_order), -1) AS m FROM playback_windows")
    .get() as { m: number };

  db.prepare(
    "INSERT INTO playback_windows (start_time, end_time, sort_order) VALUES (?1, ?2, ?3)",
  ).run(data.start_time, data.end_time, maxOrder.m + 1);

  schedulePlaybackWindows();
  return c.json({ success: true, data: getScheduleConfig() });
});

// ── PUT /admin/schedule/windows/reorder ───────────────────────────────────────

const reorderSchema = z.object({
  session_id: z.string(),
  order: z.array(z.object({ id: z.number().int().positive(), sort_order: z.number().int() })),
});

app.post("/schedule/windows/reorder", (c): Response => {
  const body = c.get("body");
  const [data, error] = validateBody(reorderSchema, body, c);
  if (error) return error;

  const stmt = db.prepare("UPDATE playback_windows SET sort_order = ?1 WHERE id = ?2");
  for (const { id, sort_order } of data.order) {
    stmt.run(sort_order, id);
  }

  return c.json({ success: true, data: getScheduleConfig() });
});

// ── PUT /admin/schedule/windows/:id ──────────────────────────────────────────

const updateWindowSchema = z.object({
  session_id: z.string(),
  start_time: z
    .string()
    .regex(/^\d{2}:\d{2}$/, "start_time must be HH:MM format")
    .optional(),
  end_time: z
    .string()
    .regex(/^\d{2}:\d{2}$/, "end_time must be HH:MM format")
    .optional(),
});

app.post("/schedule/windows/:id", (c): Response => {
  const id = Number.parseInt(c.req.param("id"), 10);
  if (Number.isNaN(id)) {
    return c.json({ success: false, error: "Invalid window id" }, 400);
  }

  const body = c.get("body");
  const [data, error] = validateBody(updateWindowSchema, body, c);
  if (error) return error;

  type WindowRow = { id: number; start_time: string; end_time: string };
  const existing = db
    .prepare("SELECT id, start_time, end_time FROM playback_windows WHERE id = ?1")
    .get(id) as WindowRow | null;

  if (!existing) {
    return c.json({ success: false, error: "Window not found" }, 404);
  }

  const updated = {
    start_time: data.start_time ?? existing.start_time,
    end_time: data.end_time ?? existing.end_time,
  };

  // Validate the full set with this window updated
  type AllWindowRow = { start_time: string; end_time: string };
  const others = db
    .prepare("SELECT start_time, end_time FROM playback_windows WHERE id != ?1")
    .all(id) as AllWindowRow[];

  const allWindows = [...others, updated];
  const validationError = validateWindows(allWindows);
  if (validationError) {
    return c.json({ success: false, error: validationError }, 400);
  }

  db.prepare("UPDATE playback_windows SET start_time = ?1, end_time = ?2 WHERE id = ?3").run(
    updated.start_time,
    updated.end_time,
    id,
  );

  schedulePlaybackWindows();
  return c.json({ success: true, data: getScheduleConfig() });
});

// ── DELETE /admin/schedule/windows/:id ───────────────────────────────────────

app.delete("/schedule/windows/:id", (c): Response => {
  const id = Number.parseInt(c.req.param("id"), 10);
  if (Number.isNaN(id)) {
    return c.json({ success: false, error: "Invalid window id" }, 400);
  }

  const row = db.prepare("SELECT id FROM playback_windows WHERE id = ?1").get(id);

  if (!row) {
    return c.json({ success: false, error: "Window not found" }, 404);
  }

  db.prepare("DELETE FROM playback_windows WHERE id = ?1").run(id);

  schedulePlaybackWindows();
  return c.json({ success: true, data: getScheduleConfig() });
});

// ── POST /admin/schedule/windows/:id/delete ───────────────────────────────────
// POST alias for web server function proxy (createServerFn always uses POST)

app.post("/schedule/windows/:id/delete", (c): Response => {
  const id = Number.parseInt(c.req.param("id"), 10);
  if (Number.isNaN(id)) {
    return c.json({ success: false, error: "Invalid window id" }, 400);
  }

  const row = db.prepare("SELECT id FROM playback_windows WHERE id = ?1").get(id);
  if (!row) {
    return c.json({ success: false, error: "Window not found" }, 404);
  }

  db.prepare("DELETE FROM playback_windows WHERE id = ?1").run(id);
  schedulePlaybackWindows();
  return c.json({ success: true, data: getScheduleConfig() });
});

export { app as adminScheduleRoutes };
