import type { MyVotesToday, SongWithVotes, VoteToggleResult } from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

export const fetchSongsToday = createServerFn({ method: "POST" })
  .inputValidator(z.object({ filter: z.enum(["hot", "rising", "new", "all"]) }))
  .handler(async ({ data }): Promise<SongWithVotes[]> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<SongWithVotes[]>("/votes/songs-today", {
      session_id: sessionId,
      filter: data.filter,
    });
  });

export const toggleVote = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      song_id: z.number().int().positive(),
      vote_type: z.union([z.literal(1), z.literal(-1)]).default(1),
    }),
  )
  .handler(async ({ data }): Promise<VoteToggleResult> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<VoteToggleResult>("/votes/toggle", {
      session_id: sessionId,
      song_id: data.song_id,
      vote_type: data.vote_type,
    });
  });

export const fetchMyVotesToday = createServerFn({ method: "POST" }).handler(
  async (): Promise<MyVotesToday> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) return { count: 0 };
    return forwardToServer<MyVotesToday>("/votes/my-votes-today", { session_id: sessionId });
  },
);
