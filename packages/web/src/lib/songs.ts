import type {
  RecentAddition,
  Song,
  SongPreview,
  TodayCount,
  YouTubeSearchResult,
} from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

const previewInputSchema = z.object({
  youtube_url: z.string().url(),
});

const addSongInputSchema = z.object({
  youtube_url: z.string().url(),
});

const searchSongsInputSchema = z.object({
  query: z.string().trim().min(2),
});

const removeSongInputSchema = z.object({
  song_id: z.number().int().positive(),
});

export const previewSong = createServerFn({ method: "POST" })
  .inputValidator(previewInputSchema)
  .handler(async ({ data }): Promise<SongPreview> => {
    return forwardToServer<SongPreview>("/songs/preview", data);
  });

export const addSong = createServerFn({ method: "POST" })
  .inputValidator(addSongInputSchema)
  .handler(async ({ data }): Promise<Song> => {
    const sessionId = getCookie("session_id");
    return forwardToServer<Song>("/songs/add", { ...data, session_id: sessionId });
  });

export const searchSongs = createServerFn({ method: "POST" })
  .inputValidator(searchSongsInputSchema)
  .handler(async ({ data }): Promise<YouTubeSearchResult[]> => {
    return forwardToServer<YouTubeSearchResult[]>("/songs/search", data);
  });

export const getTodayCount = createServerFn({ method: "POST" }).handler(
  async (): Promise<TodayCount> => {
    const sessionId = getCookie("session_id");
    return forwardToServer<TodayCount>("/songs/today-count", { session_id: sessionId });
  },
);

export const getRecentAdditions = createServerFn({ method: "POST" }).handler(
  async (): Promise<RecentAddition[]> => {
    const sessionId = getCookie("session_id");
    return forwardToServer<RecentAddition[]>("/songs/recent", { session_id: sessionId });
  },
);

export const removeSong = createServerFn({ method: "POST" })
  .inputValidator(removeSongInputSchema)
  .handler(async ({ data }): Promise<void> => {
    const sessionId = getCookie("session_id");
    await forwardToServer<void>("/songs/remove", { session_id: sessionId, ...data });
  });
