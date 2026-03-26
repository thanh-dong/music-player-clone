import type { HistoryDate, HistorySnapshot } from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

export const fetchHistoryDates = createServerFn({ method: "POST" }).handler(
  async (): Promise<HistoryDate[]> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<HistoryDate[]>("/history/dates", { session_id: sessionId });
  },
);

export const fetchHistorySnapshot = createServerFn({ method: "POST" })
  .inputValidator(z.object({ date: z.string() }))
  .handler(async ({ data }): Promise<HistorySnapshot> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<HistorySnapshot>("/history/date", {
      session_id: sessionId,
      date: data.date,
    });
  });
