import type { VoiceBotStatus, VoiceTemplate } from "@music-player/shared";
import { VOICE_BOT_MAX_VOLUME } from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

/**
 * Fetch current voice bot status (admin only).
 */
export const getVoiceBotStatus = createServerFn().handler(async (): Promise<VoiceBotStatus> => {
  const sessionId = getCookie("session_id");
  if (!sessionId) throw new Error("Not authenticated");
  return forwardToServer<VoiceBotStatus>("/admin/voice-bot/status", {
    session_id: sessionId,
  });
});

const toggleVoiceBotSchema = z.object({
  enabled: z.boolean(),
});

/**
 * Enable or disable the voice bot (admin only).
 */
export const toggleVoiceBot = createServerFn({ method: "POST" })
  .inputValidator(toggleVoiceBotSchema)
  .handler(async ({ data }): Promise<VoiceBotStatus> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<VoiceBotStatus>("/admin/voice-bot/toggle", {
      session_id: sessionId,
      ...data,
    });
  });

const setVoiceBotVolumeSchema = z.object({
  volume: z.number().min(0).max(VOICE_BOT_MAX_VOLUME),
});

/**
 * Set voice bot volume (admin only).
 */
export const setVoiceBotVolume = createServerFn({ method: "POST" })
  .inputValidator(setVoiceBotVolumeSchema)
  .handler(async ({ data }): Promise<VoiceBotStatus> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<VoiceBotStatus>("/admin/voice-bot/volume", {
      session_id: sessionId,
      ...data,
    });
  });

/**
 * Test voice bot announcement (admin only).
 * Returns the generated audio and text.
 */
export const testVoiceBotAnnouncement = createServerFn({ method: "POST" }).handler(
  async (): Promise<{ audioData: string; text: string }> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<{ audioData: string; text: string }>("/admin/voice-bot/test", {
      session_id: sessionId,
    });
  },
);

const addTemplateSchema = z.object({
  template: z.string().min(5).max(500),
});

/**
 * Add a custom voice template (admin only).
 */
export const addVoiceBotTemplate = createServerFn({ method: "POST" })
  .inputValidator(addTemplateSchema)
  .handler(async ({ data }): Promise<VoiceTemplate> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<VoiceTemplate>("/admin/voice-bot/templates/add", {
      session_id: sessionId,
      ...data,
    });
  });

const deleteTemplateSchema = z.object({
  id: z.string(),
});

/**
 * Delete a custom voice template (admin only).
 */
export const deleteVoiceBotTemplate = createServerFn({ method: "POST" })
  .inputValidator(deleteTemplateSchema)
  .handler(async ({ data }): Promise<{ deleted: string }> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<{ deleted: string }>("/admin/voice-bot/templates/delete", {
      session_id: sessionId,
      ...data,
    });
  });
