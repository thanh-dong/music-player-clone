import type {
  AdminUserRow,
  AppSettings,
  BinaryAutoUpdateConfig,
  BinaryStatusResponse,
  BinaryUpdateCheckResponse,
  BulkResolveResult,
  CookieStatusResponse,
  FlagDetail,
  FlaggedSong,
  PlaybackScheduleConfig,
  PlaylistImportResult,
  ResolveFlaggedResult,
} from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

/**
 * Guard function for admin routes.
 * Returns `{ isAdmin: true }` if the caller is an admin, `null` otherwise.
 */
export const requireAdmin = createServerFn().handler(
  async (): Promise<{ isAdmin: true } | null> => {
    const sessionId = getCookie("session_id");

    if (!sessionId) {
      return null;
    }

    try {
      await forwardToServer<AdminUserRow[]>("/admin/users/list", {
        session_id: sessionId,
      });
      return { isAdmin: true };
    } catch {
      return null;
    }
  },
);

/**
 * Fetch all users (admin only).
 */
export const listUsers = createServerFn().handler(async (): Promise<AdminUserRow[]> => {
  const sessionId = getCookie("session_id");

  if (!sessionId) {
    throw new Error("Not authenticated");
  }

  return forwardToServer<AdminUserRow[]>("/admin/users/list", {
    session_id: sessionId,
  });
});

const setAdminInputSchema = z.object({
  target_slack_id: z.string().min(1),
  is_admin: z.boolean(),
});

/**
 * Toggle admin status for a user.
 */
export const setAdmin = createServerFn({ method: "POST" })
  .inputValidator(setAdminInputSchema)
  .handler(async ({ data }): Promise<{ slack_id: string; is_admin: boolean }> => {
    const sessionId = getCookie("session_id");

    if (!sessionId) {
      throw new Error("Not authenticated");
    }

    const result = await forwardToServer<{
      slack_id: string;
      is_admin: boolean;
    }>("/admin/users/set-admin", {
      session_id: sessionId,
      ...data,
    });
    return result;
  });

const removeSongSchema = z.object({
  song_id: z.number().int().positive(),
});

const importPlaylistSchema = z.object({
  playlist_url: z.string().url(),
});

/**
 * Remove a song from today's queue (admin only).
 */
export const removeSong = createServerFn({ method: "POST" })
  .inputValidator(removeSongSchema)
  .handler(async ({ data }): Promise<void> => {
    const sessionId = getCookie("session_id");

    if (!sessionId) {
      throw new Error("Not authenticated");
    }

    await forwardToServer<void>("/admin/playlist/remove-song", {
      session_id: sessionId,
      ...data,
    });
  });

const reorderQueueSchema = z.object({
  song_ids: z.array(z.number().int().positive()),
});

/**
 * Reorder the queue manually (admin only).
 */
export const reorderQueue = createServerFn({ method: "POST" })
  .inputValidator(reorderQueueSchema)
  .handler(async ({ data }): Promise<void> => {
    const sessionId = getCookie("session_id");

    if (!sessionId) {
      throw new Error("Not authenticated");
    }

    await forwardToServer<void>("/admin/playlist/reorder", {
      session_id: sessionId,
      ...data,
    });
  });

/**
 * Import all available songs from a YouTube playlist (admin only).
 */
export const importPlaylist = createServerFn({ method: "POST" })
  .inputValidator(importPlaylistSchema)
  .handler(async ({ data }): Promise<PlaylistImportResult> => {
    const sessionId = getCookie("session_id");

    if (!sessionId) {
      throw new Error("Not authenticated");
    }

    return forwardToServer<PlaylistImportResult>("/admin/songs/import-playlist", {
      session_id: sessionId,
      ...data,
    });
  });

/**
 * Fetch all suspended (flagged) songs (admin only).
 */
export const fetchFlaggedSongs = createServerFn().handler(async (): Promise<FlaggedSong[]> => {
  const sessionId = getCookie("session_id");

  if (!sessionId) {
    throw new Error("Not authenticated");
  }

  return forwardToServer<FlaggedSong[]>("/admin/flagged/list", {
    session_id: sessionId,
  });
});

const resolveFlaggedSchema = z.object({
  song_id: z.number(),
  action: z.enum(["remove", "reinstate"]),
});

/**
 * Resolve a flagged song by removing or reinstating it (admin only).
 */
export const resolveFlaggedSong = createServerFn({ method: "POST" })
  .inputValidator(resolveFlaggedSchema)
  .handler(async ({ data }): Promise<ResolveFlaggedResult> => {
    const sessionId = getCookie("session_id");

    if (!sessionId) {
      throw new Error("Not authenticated");
    }

    return forwardToServer<ResolveFlaggedResult>("/admin/flagged/resolve", {
      session_id: sessionId,
      ...data,
    });
  });

const bulkResolveSchema = z.object({
  song_ids: z.array(z.number().int().positive()).min(1),
  action: z.enum(["remove", "reinstate"]),
});

const flagDetailInputSchema = z.object({
  song_id: z.number().int().positive(),
});

/**
 * Fetch all flaggers and their reasons for a specific song (admin only).
 */
export const fetchFlagDetail = createServerFn({ method: "POST" })
  .inputValidator(flagDetailInputSchema)
  .handler(async ({ data }): Promise<FlagDetail[]> => {
    const sessionId = getCookie("session_id");

    if (!sessionId) {
      throw new Error("Not authenticated");
    }

    return forwardToServer<FlagDetail[]>("/admin/flagged/detail", {
      session_id: sessionId,
      song_id: data.song_id,
    });
  });

/**
 * Bulk resolve flagged songs (remove or reinstate) (admin only).
 */
export const bulkResolveFlagged = createServerFn({ method: "POST" })
  .inputValidator(bulkResolveSchema)
  .handler(async ({ data }): Promise<BulkResolveResult> => {
    const sessionId = getCookie("session_id");

    if (!sessionId) {
      throw new Error("Not authenticated");
    }

    return forwardToServer<BulkResolveResult>("/admin/flagged/bulk-resolve", {
      session_id: sessionId,
      ...data,
    });
  });

/**
 * Fetch current app settings (admin only).
 */
export const fetchSettings = createServerFn().handler(async (): Promise<AppSettings> => {
  const sessionId = getCookie("session_id");
  if (!sessionId) throw new Error("Not authenticated");
  return forwardToServer<AppSettings>("/admin/settings", {
    session_id: sessionId,
  });
});

const updateSettingsSchema = z.object({
  daily_song_limit: z.number().int().min(0).max(100),
  flag_threshold: z.number().int().min(1).max(50),
  max_song_duration: z.number().int().min(0).max(21600),
});

/**
 * Update app settings (admin only).
 */
export const updateSettings = createServerFn({ method: "POST" })
  .inputValidator(updateSettingsSchema)
  .handler(async ({ data }): Promise<AppSettings> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<AppSettings>("/admin/settings/update", {
      session_id: sessionId,
      ...data,
    });
  });

// --- Binary Management ---

export const fetchBinaryStatus = createServerFn().handler(
  async (): Promise<BinaryStatusResponse> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<BinaryStatusResponse>("/admin/binaries/status", {
      session_id: sessionId,
    });
  },
);

export const checkBinaryUpdates = createServerFn().handler(
  async (): Promise<BinaryUpdateCheckResponse> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<BinaryUpdateCheckResponse>("/admin/binaries/check-updates", {
      session_id: sessionId,
    });
  },
);

const updateBinarySchema = z.object({
  binary: z.enum(["yt-dlp", "ffmpeg"]),
});

export const updateBinary = createServerFn({ method: "POST" })
  .inputValidator(updateBinarySchema)
  .handler(async ({ data }): Promise<{ started: boolean; binary: string }> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<{ started: boolean; binary: string }>("/admin/binaries/update", {
      session_id: sessionId,
      ...data,
    });
  });

export const cancelBinaryUpdate = createServerFn({ method: "POST" }).handler(
  async (): Promise<{ cancelled: boolean }> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<{ cancelled: boolean }>("/admin/binaries/cancel", {
      session_id: sessionId,
    });
  },
);

// ── Binary Auto-Update Schedule ──────────────────────────────────────────────

export const fetchBinaryAutoUpdateConfig = createServerFn().handler(
  async (): Promise<BinaryAutoUpdateConfig> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<BinaryAutoUpdateConfig>("/admin/binaries/auto-update", {
      session_id: sessionId,
    });
  },
);

const binaryAutoUpdateConfigSchema = z.object({
  enabled: z.boolean().optional(),
  time: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional(),
});

export const updateBinaryAutoUpdateConfig = createServerFn({ method: "POST" })
  .inputValidator(binaryAutoUpdateConfigSchema)
  .handler(async ({ data }): Promise<BinaryAutoUpdateConfig> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<BinaryAutoUpdateConfig>("/admin/binaries/auto-update/config", {
      session_id: sessionId,
      ...data,
    });
  });

// --- Cookie Management ---

export const fetchCookieStatus = createServerFn().handler(
  async (): Promise<CookieStatusResponse> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<CookieStatusResponse>("/admin/cookies/status", {
      session_id: sessionId,
    });
  },
);

const uploadCookiesSchema = z.object({
  content_base64: z.string().min(1),
});

export const uploadCookies = createServerFn({ method: "POST" })
  .inputValidator(uploadCookiesSchema)
  .handler(async ({ data }): Promise<CookieStatusResponse> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<CookieStatusResponse>("/admin/cookies/upload", {
      session_id: sessionId,
      ...data,
    });
  });

export const deleteCookies = createServerFn({ method: "POST" }).handler(async (): Promise<void> => {
  const sessionId = getCookie("session_id");
  if (!sessionId) throw new Error("Not authenticated");
  await forwardToServer<void>("/admin/cookies/delete", {
    session_id: sessionId,
  });
});

// ── Playback Schedule ─────────────────────────────────────────────────────────

export const fetchSchedule = createServerFn().handler(async (): Promise<PlaybackScheduleConfig> => {
  const sessionId = getCookie("session_id");
  if (!sessionId) throw new Error("Not authenticated");
  return forwardToServer<PlaybackScheduleConfig>("/admin/schedule", {
    session_id: sessionId,
  });
});

const updateScheduleConfigSchema = z.object({
  enabled: z.boolean().optional(),
  timezone: z.string().optional(),
  finish_current_song: z.boolean().optional(),
});

export const updateScheduleConfig = createServerFn({ method: "POST" })
  .inputValidator(updateScheduleConfigSchema)
  .handler(async ({ data }): Promise<PlaybackScheduleConfig> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<PlaybackScheduleConfig>("/admin/schedule/config", {
      session_id: sessionId,
      ...data,
    });
  });

const windowTimeSchema = z.object({
  start_time: z.string().regex(/^\d{2}:\d{2}$/),
  end_time: z.string().regex(/^\d{2}:\d{2}$/),
});

export const addScheduleWindow = createServerFn({ method: "POST" })
  .inputValidator(windowTimeSchema)
  .handler(async ({ data }): Promise<PlaybackScheduleConfig> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<PlaybackScheduleConfig>("/admin/schedule/windows", {
      session_id: sessionId,
      ...data,
    });
  });

const updateWindowSchema = z.object({
  id: z.number().int().positive(),
  start_time: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional(),
  end_time: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional(),
});

export const updateScheduleWindow = createServerFn({ method: "POST" })
  .inputValidator(updateWindowSchema)
  .handler(async ({ data }): Promise<PlaybackScheduleConfig> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    const { id, ...rest } = data;
    return forwardToServer<PlaybackScheduleConfig>(`/admin/schedule/windows/${id}`, {
      session_id: sessionId,
      ...rest,
    });
  });

const deleteWindowSchema = z.object({
  id: z.number().int().positive(),
});

export const deleteScheduleWindow = createServerFn({ method: "POST" })
  .inputValidator(deleteWindowSchema)
  .handler(async ({ data }): Promise<PlaybackScheduleConfig> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<PlaybackScheduleConfig>(`/admin/schedule/windows/${data.id}/delete`, {
      session_id: sessionId,
    });
  });

const reorderWindowsSchema = z.object({
  order: z.array(z.object({ id: z.number().int().positive(), sort_order: z.number().int() })),
});

export const reorderScheduleWindows = createServerFn({ method: "POST" })
  .inputValidator(reorderWindowsSchema)
  .handler(async ({ data }): Promise<PlaybackScheduleConfig> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<PlaybackScheduleConfig>("/admin/schedule/windows/reorder", {
      session_id: sessionId,
      ...data,
    });
  });
