import type { MuteSongResult } from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

const muteSongInputSchema = z.object({
  song_id: z.number().int().positive(),
});

export const muteSong = createServerFn({ method: "POST" })
  .inputValidator(muteSongInputSchema)
  .handler(async ({ data }): Promise<MuteSongResult> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<MuteSongResult>("/songs/mute", {
      session_id: sessionId,
      song_id: data.song_id,
    });
  });

const unmuteSongInputSchema = z.object({
  youtube_id: z.string().min(1),
});

export const unmuteSong = createServerFn({ method: "POST" })
  .inputValidator(unmuteSongInputSchema)
  .handler(async ({ data }): Promise<void> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    await forwardToServer<void>("/songs/unmute", {
      session_id: sessionId,
      youtube_id: data.youtube_id,
    });
  });
