import type { FlagResult, UnflagResult } from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

const flagSongInputSchema = z.object({
  song_id: z.number().int().positive(),
  reason: z.string().max(500).optional(),
});

export const flagSong = createServerFn({ method: "POST" })
  .inputValidator(flagSongInputSchema)
  .handler(async ({ data }): Promise<FlagResult> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<FlagResult>("/songs/flag", {
      session_id: sessionId,
      song_id: data.song_id,
      reason: data.reason,
    });
  });

const unflagSongInputSchema = z.object({
  song_id: z.number().int().positive(),
});

export const unflagSong = createServerFn({ method: "POST" })
  .inputValidator(unflagSongInputSchema)
  .handler(async ({ data }): Promise<UnflagResult> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<UnflagResult>("/songs/unflag", {
      session_id: sessionId,
      song_id: data.song_id,
    });
  });
