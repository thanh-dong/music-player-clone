import type { BinaryStatusResponse, BinaryUpdateCheckResponse } from "@music-player/shared";
import { Hono } from "hono";
import { z } from "zod";
import {
  cancelUpdate,
  checkUpdate,
  getBinaryInfo,
  getBinaryState,
  isAnyUpdateRunning,
  updateBinary,
} from "../../lib/binary-manager.js";
import {
  getBinaryAutoUpdateConfig,
  setBinaryAutoUpdateConfig,
} from "../../lib/binary-update-scheduler.js";
import {
  broadcastAudioFinished,
  broadcastBinaryUpdateProgress,
  broadcastNowPlayingChanged,
} from "../../lib/broadcast.js";
import type { AdminEnv } from "../../lib/middleware.js";
import { setAppState } from "../../lib/slack-notify.js";
import { stopAudio } from "../../lib/stream-session.js";
import { validateBody } from "../../lib/validate.js";

const app = new Hono<AdminEnv>();

// POST /admin/binaries/status — get installed versions + in-memory state
app.post("/status", async (c): Promise<Response> => {
  const [ytDlp, ffmpeg] = await Promise.all([getBinaryInfo("yt-dlp"), getBinaryInfo("ffmpeg")]);

  const data: BinaryStatusResponse = { ytDlp, ffmpeg };
  return c.json({
    success: true,
    data,
    state: {
      "yt-dlp": getBinaryState("yt-dlp"),
      ffmpeg: getBinaryState("ffmpeg"),
    },
  });
});

// POST /admin/binaries/check-updates — compare installed vs GitHub latest
app.post("/check-updates", async (c): Promise<Response> => {
  const [ytDlp, ffmpeg] = await Promise.all([checkUpdate("yt-dlp"), checkUpdate("ffmpeg")]);

  const data: BinaryUpdateCheckResponse = { ytDlp, ffmpeg };
  return c.json({ success: true, data });
});

// POST /admin/binaries/update — start update in background, emit progress via socket
const updateSchema = z.object({
  binary: z.enum(["yt-dlp", "ffmpeg"]),
});

app.post("/update", async (c): Promise<Response> => {
  const body = c.get("body");
  const [data, error] = validateBody(updateSchema, body, c);
  if (error) return error;

  const alreadyUpdating = isAnyUpdateRunning();
  if (alreadyUpdating) {
    return c.json({ success: false, error: `Already updating ${alreadyUpdating}` }, 409);
  }

  // Stop playback first, then start background update
  stopAudio();
  setAppState("now_playing_id", "");
  broadcastAudioFinished();
  broadcastNowPlayingChanged(null);

  // Fire and forget — progress comes via socket
  updateBinary(data.binary, (payload) => {
    console.log(`[binary-update] ${payload.binary}: ${payload.step}`, payload.error ?? "");
    broadcastBinaryUpdateProgress(payload);
  });

  return c.json({ success: true, data: { started: true, binary: data.binary } });
});

// POST /admin/binaries/cancel — cancel a running update
app.post("/cancel", (c): Response => {
  const cancelled = cancelUpdate();
  if (!cancelled) {
    return c.json({ success: false, error: "No update in progress" }, 409);
  }
  return c.json({ success: true, data: { cancelled: true } });
});

// POST /admin/binaries/auto-update — get current auto-update config
app.post("/auto-update", (c): Response => {
  return c.json({ success: true, data: getBinaryAutoUpdateConfig() });
});

// POST /admin/binaries/auto-update/config — update auto-update config
const autoUpdateConfigSchema = z.object({
  enabled: z.boolean().optional(),
  time: z
    .string()
    .regex(/^\d{2}:\d{2}$/, "time must be HH:MM format")
    .optional(),
});

app.post("/auto-update/config", (c): Response => {
  const body = c.get("body");
  const [data, error] = validateBody(autoUpdateConfigSchema, body, c);
  if (error) return error;

  const updated = setBinaryAutoUpdateConfig(data);
  return c.json({ success: true, data: updated });
});

export { app as adminBinariesRoutes };
