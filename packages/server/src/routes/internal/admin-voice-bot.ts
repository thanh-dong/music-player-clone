import type { VoiceBotStatus } from "@music-player/shared";
import { VOICE_BOT_MAX_VOLUME } from "@music-player/shared";
import { Hono } from "hono";
import { z } from "zod";
import { broadcastVoiceBotStatus, broadcastVoiceBotVolume } from "../../lib/broadcast.js";
import type { AdminEnv } from "../../lib/middleware.js";
import { getAppState, setAppState } from "../../lib/slack-notify.js";
import { todayHCM } from "../../lib/time.js";
import { validateBody } from "../../lib/validate.js";
import {
  generateTestAnnouncement,
  getAllTemplates,
  getCustomTemplates,
  saveCustomTemplates,
} from "../../lib/voice-bot.js";

const app = new Hono<AdminEnv>();

// ── POST /status ─────────────────────────────────────────────────────

app.post("/status", (c): Response => {
  const body = c.get("body");
  const [, error] = validateBody(z.object({ session_id: z.string().uuid() }), body, c);
  if (error) return error;

  const status: VoiceBotStatus = {
    enabled: getAppState("voice_bot_enabled") !== "0",
    volume: Number.parseFloat(getAppState("voice_bot_volume") ?? "1.0"),
    templates: getAllTemplates(),
    stats: {
      announcementsToday:
        getAppState("voice_bot_announcements_date") === todayHCM()
          ? Number.parseInt(getAppState("voice_bot_announcements_today") ?? "0", 10)
          : 0,
      lastPlayedAt: getAppState("voice_bot_last_announcement"),
      lastAnnouncementText: getAppState("voice_bot_last_announcement_text"),
    },
  };

  return c.json({ success: true, data: status });
});

// ── POST /toggle ─────────────────────────────────────────────────────

const toggleSchema = z.object({
  session_id: z.string().uuid(),
  enabled: z.boolean(),
});

app.post("/toggle", (c): Response => {
  const body = c.get("body");
  const [data, error] = validateBody(toggleSchema, body, c);
  if (error) return error;

  setAppState("voice_bot_enabled", data.enabled ? "1" : "0");
  broadcastVoiceBotStatus(data.enabled);

  return c.json({ success: true, data: { enabled: data.enabled } });
});

// ── POST /volume ─────────────────────────────────────────────────────

const volumeSchema = z.object({
  session_id: z.string().uuid(),
  volume: z.number().min(0).max(VOICE_BOT_MAX_VOLUME),
});

app.post("/volume", (c): Response => {
  const body = c.get("body");
  const [data, error] = validateBody(volumeSchema, body, c);
  if (error) return error;

  setAppState("voice_bot_volume", String(data.volume));
  broadcastVoiceBotVolume(data.volume);

  return c.json({ success: true, data: { volume: data.volume } });
});

// ── POST /test ───────────────────────────────────────────────────────

const testSchema = z.object({
  session_id: z.string().uuid(),
});

app.post("/test", async (c): Promise<Response> => {
  const body = c.get("body");
  const [, error] = validateBody(testSchema, body, c);
  if (error) return error;

  try {
    const announcement = await generateTestAnnouncement("Bohemian Rhapsody", "Test User");
    return c.json({ success: true, data: announcement });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error generating announcement";
    console.error("[voice-bot] Test announcement failed:", message);
    return c.json({ success: false, error: message }, 500);
  }
});

// ── POST /templates/add ──────────────────────────────────────────────

const addTemplateSchema = z.object({
  session_id: z.string().uuid(),
  template: z.string().min(5).max(500),
});

app.post("/templates/add", (c): Response => {
  const body = c.get("body");
  const [data, error] = validateBody(addTemplateSchema, body, c);
  if (error) return error;

  // Validate template contains placeholders
  if (!data.template.includes("{{song}}") || !data.template.includes("{{user}}")) {
    return c.json(
      { success: false, error: "Template must contain both {{song}} and {{user}} placeholders" },
      400,
    );
  }

  const custom = getCustomTemplates();
  const id = `custom-${Date.now()}`;
  custom.push({ id, template: data.template });
  saveCustomTemplates(custom);

  return c.json({ success: true, data: { id, template: data.template } });
});

// ── POST /templates/delete ──────────────────────────────────────────

const deleteTemplateSchema = z.object({
  session_id: z.string().uuid(),
  id: z.string().startsWith("custom-"),
});

app.post("/templates/delete", (c): Response => {
  const body = c.get("body");
  const [data, error] = validateBody(deleteTemplateSchema, body, c);
  if (error) return error;

  const custom = getCustomTemplates();
  const filtered = custom.filter((t) => t.id !== data.id);
  if (filtered.length === custom.length) {
    return c.json({ success: false, error: "Template not found" }, 404);
  }

  saveCustomTemplates(filtered);
  return c.json({ success: true, data: { deleted: data.id } });
});

export { app as adminVoiceBotRoutes };
