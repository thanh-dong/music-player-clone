import type {
  Song,
  UserPlaylist,
  UserPlaylistImportSummary,
  UserPlaylistSong,
} from "@music-player/shared";
import { PLAYLIST_NAME_MAX_LENGTH } from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

export const listUserPlaylists = createServerFn({ method: "POST" }).handler(
  async (): Promise<UserPlaylist[]> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<UserPlaylist[]>("/user-playlists/list", { session_id: sessionId });
  },
);

const createInputSchema = z.object({
  name: z.string().min(1).max(PLAYLIST_NAME_MAX_LENGTH),
});

export const createUserPlaylist = createServerFn({ method: "POST" })
  .inputValidator(createInputSchema)
  .handler(async ({ data }): Promise<UserPlaylist> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<UserPlaylist>("/user-playlists/create", {
      session_id: sessionId,
      name: data.name,
    });
  });

const renameInputSchema = z.object({
  playlist_id: z.number().int().positive(),
  name: z.string().min(1).max(PLAYLIST_NAME_MAX_LENGTH),
});

export const renameUserPlaylist = createServerFn({ method: "POST" })
  .inputValidator(renameInputSchema)
  .handler(async ({ data }): Promise<{ id: number }> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<{ id: number }>("/user-playlists/rename", {
      session_id: sessionId,
      playlist_id: data.playlist_id,
      name: data.name,
    });
  });

const deleteInputSchema = z.object({
  playlist_id: z.number().int().positive(),
});

export const deleteUserPlaylist = createServerFn({ method: "POST" })
  .inputValidator(deleteInputSchema)
  .handler(async ({ data }): Promise<{ id: number }> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<{ id: number }>("/user-playlists/delete", {
      session_id: sessionId,
      playlist_id: data.playlist_id,
    });
  });

const setCoverInputSchema = z.object({
  playlist_id: z.number().int().positive(),
  youtube_id: z.string().min(1),
});

export const setUserPlaylistCover = createServerFn({ method: "POST" })
  .inputValidator(setCoverInputSchema)
  .handler(async ({ data }): Promise<{ id: number }> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<{ id: number }>("/user-playlists/set-cover", {
      session_id: sessionId,
      playlist_id: data.playlist_id,
      youtube_id: data.youtube_id,
    });
  });

const playlistIdInputSchema = z.object({
  playlist_id: z.number().int().positive(),
});

export const getUserPlaylistSongs = createServerFn({ method: "POST" })
  .inputValidator(playlistIdInputSchema)
  .handler(async ({ data }): Promise<UserPlaylistSong[]> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<UserPlaylistSong[]>("/user-playlists/songs/list", {
      session_id: sessionId,
      playlist_id: data.playlist_id,
    });
  });

const addSongInputSchema = z.object({
  playlist_id: z.number().int().positive(),
  youtube_url: z.string().min(1),
});

export const addSongToUserPlaylist = createServerFn({ method: "POST" })
  .inputValidator(addSongInputSchema)
  .handler(async ({ data }): Promise<UserPlaylistSong> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<UserPlaylistSong>("/user-playlists/songs/add", {
      session_id: sessionId,
      playlist_id: data.playlist_id,
      youtube_url: data.youtube_url,
    });
  });

const removeSongInputSchema = z.object({
  playlist_id: z.number().int().positive(),
  youtube_id: z.string().min(1),
});

export const removeSongFromUserPlaylist = createServerFn({ method: "POST" })
  .inputValidator(removeSongInputSchema)
  .handler(async ({ data }): Promise<{ youtube_id: string }> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<{ youtube_id: string }>("/user-playlists/songs/remove", {
      session_id: sessionId,
      playlist_id: data.playlist_id,
      youtube_id: data.youtube_id,
    });
  });

const removeBulkInputSchema = z.object({
  playlist_id: z.number().int().positive(),
  youtube_ids: z.array(z.string().min(1)).min(1),
});

export const bulkRemoveSongsFromUserPlaylist = createServerFn({ method: "POST" })
  .inputValidator(removeBulkInputSchema)
  .handler(async ({ data }): Promise<{ removed_count: number }> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<{ removed_count: number }>("/user-playlists/songs/remove-bulk", {
      session_id: sessionId,
      playlist_id: data.playlist_id,
      youtube_ids: data.youtube_ids,
    });
  });

const queueSongInputSchema = z.object({
  playlist_id: z.number().int().positive(),
  youtube_id: z.string().min(1),
});

export const addPlaylistSongToQueue = createServerFn({ method: "POST" })
  .inputValidator(queueSongInputSchema)
  .handler(async ({ data }): Promise<{ song: Song }> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<{ song: Song }>("/user-playlists/songs/queue", {
      session_id: sessionId,
      playlist_id: data.playlist_id,
      youtube_id: data.youtube_id,
    });
  });

const importInputSchema = z.object({
  playlist_id: z.number().int().positive(),
  playlist_url: z.string().url(),
});

export const importYouTubePlaylistIntoUserPlaylist = createServerFn({ method: "POST" })
  .inputValidator(importInputSchema)
  .handler(async ({ data }): Promise<UserPlaylistImportSummary> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<UserPlaylistImportSummary>("/user-playlists/import", {
      session_id: sessionId,
      playlist_id: data.playlist_id,
      playlist_url: data.playlist_url,
    });
  });

export interface PlaylistPreview {
  total_videos: number;
  available_count: number;
  unavailable_count: number;
  first_video: { youtube_id: string; title: string } | null;
}

const previewPlaylistInputSchema = z.object({
  playlist_url: z.string().url(),
});

export const previewYouTubePlaylist = createServerFn({ method: "POST" })
  .inputValidator(previewPlaylistInputSchema)
  .handler(async ({ data }): Promise<PlaylistPreview> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<PlaylistPreview>("/user-playlists/preview-playlist", {
      session_id: sessionId,
      playlist_url: data.playlist_url,
    });
  });

export interface BulkQueueResult {
  queued_count: number;
  skipped_count: number;
  errors: string[];
}

const bulkQueueInputSchema = z.object({
  playlist_id: z.number().int().positive(),
  youtube_ids: z.array(z.string().min(1)).min(1),
});

export const bulkQueuePlaylistSongs = createServerFn({ method: "POST" })
  .inputValidator(bulkQueueInputSchema)
  .handler(async ({ data }): Promise<BulkQueueResult> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<BulkQueueResult>("/user-playlists/songs/queue-bulk", {
      session_id: sessionId,
      playlist_id: data.playlist_id,
      youtube_ids: data.youtube_ids,
    });
  });

const containingPlaylistsInputSchema = z.object({
  youtube_id: z.string().min(1),
});

export const getSongContainingPlaylists = createServerFn({ method: "POST" })
  .inputValidator(containingPlaylistsInputSchema)
  .handler(async ({ data }): Promise<number[]> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    const result = await forwardToServer<{ playlist_ids: number[] }>(
      "/user-playlists/songs/containing-playlists",
      {
        session_id: sessionId,
        youtube_id: data.youtube_id,
      },
    );
    return result.playlist_ids;
  });
