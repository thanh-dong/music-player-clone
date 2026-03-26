import type { ReactionToggleResult } from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

const toggleReactionInputSchema = z.object({
  song_id: z.number().int().positive(),
  emoji: z.string().min(1),
});

export const toggleReaction = createServerFn({ method: "POST" })
  .inputValidator(toggleReactionInputSchema)
  .handler(async ({ data }): Promise<ReactionToggleResult> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<ReactionToggleResult>("/reactions/toggle", {
      session_id: sessionId,
      song_id: data.song_id,
      emoji: data.emoji,
    });
  });
