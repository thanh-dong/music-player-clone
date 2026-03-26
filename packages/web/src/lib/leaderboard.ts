import type { LeaderboardAchievementCard, LeaderboardRanking } from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

export const fetchLeaderboardRankings = createServerFn({ method: "POST" })
  .inputValidator(z.object({ period: z.enum(["week", "month", "all"]) }))
  .handler(async ({ data }): Promise<LeaderboardRanking[]> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<LeaderboardRanking[]>("/leaderboard/rankings", {
      session_id: sessionId,
      period: data.period,
    });
  });

export const fetchLeaderboardAchievements = createServerFn({ method: "POST" }).handler(
  async (): Promise<LeaderboardAchievementCard[]> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<LeaderboardAchievementCard[]>("/leaderboard/achievements", {
      session_id: sessionId,
    });
  },
);
