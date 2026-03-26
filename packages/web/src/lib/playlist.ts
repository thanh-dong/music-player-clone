import type {
  DashboardStats,
  NowPlaying,
  PlaylistResponse,
  PublicUpNext,
} from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

export const fetchTodayPlaylist = createServerFn({ method: "POST" }).handler(
  async (): Promise<PlaylistResponse> => {
    const sessionId = getCookie("session_id");
    return forwardToServer<PlaylistResponse>("/playlist/today", {
      session_id: sessionId ?? undefined,
    });
  },
);

export const fetchNowPlaying = createServerFn({ method: "POST" }).handler(
  async (): Promise<NowPlaying | null> => {
    const sessionId = getCookie("session_id");
    return forwardToServer<NowPlaying | null>("/playlist/now-playing", {
      session_id: sessionId ?? undefined,
    });
  },
);

export const fetchPublicNowPlaying = createServerFn({ method: "POST" }).handler(
  async (): Promise<NowPlaying | null> => {
    return forwardToServer<NowPlaying | null>("/playlist/now-playing-public", {});
  },
);

export const fetchPublicUpNext = createServerFn({ method: "POST" }).handler(
  async (): Promise<PublicUpNext | null> => {
    return forwardToServer<PublicUpNext | null>("/playlist/up-next-public", {});
  },
);

export const fetchDashboardStats = createServerFn({ method: "POST" }).handler(
  async (): Promise<DashboardStats> => {
    const sessionId = getCookie("session_id");
    return forwardToServer<DashboardStats>("/dashboard/stats", {
      session_id: sessionId ?? undefined,
    });
  },
);

const markSongPlayedInput = z.object({
  song_id: z.number().int().positive(),
});

export const markSongPlayed = createServerFn({ method: "POST" })
  .inputValidator(markSongPlayedInput)
  .handler(async ({ data }): Promise<void> => {
    await forwardToServer<void>("/playlist/mark-played", {
      song_id: data.song_id,
    });
  });

const reportUnplayableInput = z.object({
  song_id: z.number().int().positive(),
});

export const reportUnplayable = createServerFn({ method: "POST" })
  .inputValidator(reportUnplayableInput)
  .handler(async ({ data }): Promise<void> => {
    await forwardToServer<void>("/playlist/report-unplayable", {
      song_id: data.song_id,
    });
  });

const playSongInput = z.object({
  song_id: z.number().int().positive(),
  force_replay: z.boolean().optional(),
  force_outside_schedule: z.boolean().optional(),
});

export const playSong = createServerFn({ method: "POST" })
  .inputValidator(playSongInput)
  .handler(async ({ data }): Promise<NowPlaying> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) {
      throw new Error("Not authenticated");
    }
    return forwardToServer<NowPlaying>("/admin/playlist/play-song", {
      session_id: sessionId,
      song_id: data.song_id,
      force_replay: data.force_replay,
      force_outside_schedule: data.force_outside_schedule,
    });
  });

export const pauseBroadcast = createServerFn({ method: "POST" }).handler(
  async (): Promise<void> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) {
      throw new Error("Not authenticated");
    }
    await forwardToServer<void>("/admin/playlist/pause", { session_id: sessionId });
  },
);

export const resumeBroadcast = createServerFn({ method: "POST" }).handler(
  async (): Promise<void> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) {
      throw new Error("Not authenticated");
    }
    await forwardToServer<void>("/admin/playlist/resume", { session_id: sessionId });
  },
);

export const stopBroadcast = createServerFn({ method: "POST" }).handler(async (): Promise<void> => {
  const sessionId = getCookie("session_id");
  if (!sessionId) {
    throw new Error("Not authenticated");
  }
  await forwardToServer<void>("/admin/playlist/stop", { session_id: sessionId });
});

const seekBroadcastInput = z.object({
  seek_seconds: z.number().min(0),
});

export const seekBroadcast = createServerFn({ method: "POST" })
  .inputValidator(seekBroadcastInput)
  .handler(async ({ data }): Promise<void> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) {
      throw new Error("Not authenticated");
    }

    await forwardToServer<void>("/admin/playlist/seek", {
      session_id: sessionId,
      seek_seconds: data.seek_seconds,
    });
  });
