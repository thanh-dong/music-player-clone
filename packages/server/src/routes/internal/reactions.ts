import type { ReactionGroup } from "@music-player/shared";
import { REACTION_EMOJI_MAX_LENGTH, SocketEvent } from "@music-player/shared";
import { Hono } from "hono";
import { z } from "zod";
import db, { isDemoContext } from "../../lib/db.js";
import { io } from "../../lib/io.js";
import type { AdminEnv } from "../../lib/middleware.js";
import { authMiddleware } from "../../lib/middleware.js";
import { validateBody } from "../../lib/validate.js";

const app = new Hono<AdminEnv>();

// ── Reactions routes ──────────────────────────────────────────────────

app.use("/*", authMiddleware);

const toggleReactionSchema = z.object({
  song_id: z.number().int().positive(),
  emoji: z.string().min(1, "Emoji is required").max(REACTION_EMOJI_MAX_LENGTH, "Emoji too long"),
});

const listReactionsSchema = z.object({
  song_id: z.number().int().positive(),
});

function getReactionGroups(songId: number): ReactionGroup[] {
  type Row = { emoji: string; user_id: string };
  const rows = db
    .prepare(`SELECT emoji, user_id FROM song_reactions WHERE song_id = ?1 ORDER BY created_at ASC`)
    .all(songId) as Row[];

  const groupMap = new Map<string, { count: number; user_ids: string[] }>();
  for (const row of rows) {
    const existing = groupMap.get(row.emoji);
    if (existing) {
      existing.count += 1;
      existing.user_ids.push(row.user_id);
    } else {
      groupMap.set(row.emoji, { count: 1, user_ids: [row.user_id] });
    }
  }

  return Array.from(groupMap.entries()).map(([emoji, data]) => ({
    emoji,
    count: data.count,
    user_ids: data.user_ids,
  }));
}

app.post("/toggle", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(toggleReactionSchema, body, c);
  if (error) return error;

  const song = db.prepare(`SELECT id FROM songs WHERE id = ?1`).get(data.song_id) as {
    id: number;
  } | null;

  if (!song) {
    return c.json({ success: false, error: "Song not found" }, 404);
  }

  const existing = db
    .prepare(`SELECT 1 FROM song_reactions WHERE song_id = ?1 AND user_id = ?2 AND emoji = ?3`)
    .get(data.song_id, user.slack_id, data.emoji) as { 1: number } | null;

  let reacted: boolean;

  if (existing) {
    db.prepare(`DELETE FROM song_reactions WHERE song_id = ?1 AND user_id = ?2 AND emoji = ?3`).run(
      data.song_id,
      user.slack_id,
      data.emoji,
    );
    reacted = false;
  } else {
    db.prepare(`INSERT INTO song_reactions (song_id, user_id, emoji) VALUES (?1, ?2, ?3)`).run(
      data.song_id,
      user.slack_id,
      data.emoji,
    );
    reacted = true;
  }

  const reactions = getReactionGroups(data.song_id);

  // Broadcast to all clients
  const payload = {
    song_id: data.song_id,
    reactions,
    changed: {
      emoji: data.emoji,
      user_id: user.slack_id,
      user_name: user.display_name,
      action: reacted ? ("added" as const) : ("removed" as const),
    },
  };

  if (isDemoContext()) {
    io.to("demo").emit(SocketEvent.REACTIONS_UPDATED, payload);
  } else {
    io.emit(SocketEvent.REACTIONS_UPDATED, payload);
  }

  return c.json({ success: true, data: { reacted, reactions } });
});

app.post("/list", (c) => {
  const body = c.get("body");
  const [data, error] = validateBody(listReactionsSchema, body, c);
  if (error) return error;

  const reactions = getReactionGroups(data.song_id);
  return c.json({ success: true, data: { reactions } });
});

export { app as reactionsRoutes };
