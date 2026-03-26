import type { HistoryDate, HistorySong } from "@music-player/shared";
import { HISTORY_DATES_LIMIT } from "@music-player/shared";
import { Hono } from "hono";
import { z } from "zod";
import db from "../../lib/db.js";
import type { AdminEnv } from "../../lib/middleware.js";
import { authMiddleware } from "../../lib/middleware.js";
import { validate } from "../../lib/validate.js";

const app = new Hono<AdminEnv>();

type HistorySnapshotRow = {
  id: number;
  youtube_id: string;
  title: string;
  thumbnail_url: string | null;
  added_by_name: string;
  vote_count: number;
  created_at: string;
};

app.use("/dates", authMiddleware);

app.post("/dates", async (c) => {
  const rows = db
    .prepare(`SELECT date, snapshot FROM history ORDER BY date DESC LIMIT ?1`)
    .all(HISTORY_DATES_LIMIT) as { date: string; snapshot: string }[];

  const data: HistoryDate[] = rows.map((row) => {
    const songs = JSON.parse(row.snapshot) as HistorySnapshotRow[];
    return {
      date: row.date,
      song_count: songs.length,
      top_song_title: songs[0]?.title ?? null,
    };
  });

  return c.json({ success: true, data });
});

const historyDateSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
});

app.use("/date", authMiddleware);

app.post("/date", async (c) => {
  const [data, error] = await validate(historyDateSchema, c);
  if (error) return error;

  const row = db.prepare("SELECT snapshot FROM history WHERE date = ?1").get(data.date) as {
    snapshot: string;
  } | null;

  if (!row) {
    return c.json({ success: false, error: "No archive found for that date" }, 404);
  }

  const snapshotRows = JSON.parse(row.snapshot) as HistorySnapshotRow[];
  const songs: HistorySong[] = snapshotRows.map((s, i) => ({
    rank: i + 1,
    youtube_id: s.youtube_id,
    title: s.title,
    thumbnail_url: s.thumbnail_url,
    added_by_name: s.added_by_name,
    vote_count: s.vote_count,
  }));

  return c.json({ success: true, data: { date: data.date, songs } });
});

export { app as historyRoutes };
