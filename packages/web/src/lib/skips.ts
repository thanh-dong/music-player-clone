import type { SkipStatus, SkipUseResult } from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

const skipUseInputSchema = z.object({
  song_id: z.number().int().positive(),
});

export const fetchSkipStatus = createServerFn({ method: "POST" }).handler(
  async (): Promise<SkipStatus> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) return { used: false, iso_week: "", feature_enabled: true };
    return forwardToServer<SkipStatus>("/skips/status", { session_id: sessionId });
  },
);

export const submitLuckySkip = createServerFn({ method: "POST" })
  .inputValidator(skipUseInputSchema)
  .handler(async ({ data }): Promise<SkipUseResult> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<SkipUseResult>("/skips/use", {
      session_id: sessionId,
      song_id: data.song_id,
    });
  });
