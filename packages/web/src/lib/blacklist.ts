// packages/web/src/lib/blacklist.ts
import type {
  BlacklistedSong,
  BlockedGenre,
  BlockSongResult,
  GenreBlockResult,
} from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

export const fetchBlacklistedSongs = createServerFn({ method: "POST" }).handler(
  async (): Promise<BlacklistedSong[]> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<BlacklistedSong[]>("/admin/blacklist/songs/list", {
      session_id: sessionId,
    });
  },
);

const blockSongInputSchema = z.object({
  youtube_id: z.string().min(1),
  title: z.string().min(1),
  reason: z.string().optional(),
});

export const blockSong = createServerFn({ method: "POST" })
  .inputValidator(blockSongInputSchema)
  .handler(async ({ data }): Promise<BlockSongResult> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<BlockSongResult>("/admin/blacklist/songs/add", {
      session_id: sessionId,
      ...data,
    });
  });

const unblockSongInputSchema = z.object({
  youtube_id: z.string().min(1),
});

export const unblockSong = createServerFn({ method: "POST" })
  .inputValidator(unblockSongInputSchema)
  .handler(async ({ data }): Promise<void> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    await forwardToServer<void>("/admin/blacklist/songs/remove", {
      session_id: sessionId,
      ...data,
    });
  });

export const fetchBlockedGenres = createServerFn({ method: "POST" }).handler(
  async (): Promise<BlockedGenre[]> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<BlockedGenre[]>("/admin/blacklist/genres/list", {
      session_id: sessionId,
    });
  },
);

const setGenreBlockInputSchema = z.object({
  genre: z.string().min(1),
  blocked: z.boolean(),
});

export const setGenreBlock = createServerFn({ method: "POST" })
  .inputValidator(setGenreBlockInputSchema)
  .handler(async ({ data }): Promise<GenreBlockResult> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<GenreBlockResult>("/admin/blacklist/genres/set", {
      session_id: sessionId,
      ...data,
    });
  });
