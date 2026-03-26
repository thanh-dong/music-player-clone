import { beforeEach, describe, expect, it, mock } from "bun:test";

mock.module("../../lib/stream-session.js", () => ({
  getCurrentStreamInfo: mock(() => null),
  getPausedStreamInfo: mock(() => null),
  isAudioPlaying: mock(() => false),
  isAudioProcessing: mock(() => false),
}));

mock.module("../../lib/slack-notify.js", () => ({
  getAppState: mock(() => null),
  postToMusic: mock(async () => {}),
  getDailySongLimit: mock(() => 3),
  getFlagThreshold: mock(() => 3),
}));

mock.module("../../lib/broadcast.js", () => ({
  broadcastQueueUpdated: mock(() => {}),
  broadcastReactionsUpdated: mock(() => {}),
  getRankedSongs: mock(() => []),
  scheduleDebouncedLeaderboardBroadcast: mock(() => {}),
}));

mock.module("../../lib/points.js", () => ({
  awardPoints: mock(() => {}),
}));

mock.module("../../lib/io.js", () => ({
  io: {
    emit: mock(() => {}),
    to: mock(() => ({ emit: mock(() => {}) })),
  },
}));

mock.module("../../lib/middleware.js", () => ({
  authMiddleware: mock(async (_c: unknown, next: () => Promise<void>) => {
    await next();
  }),
  adminMiddleware: mock(async (_c: unknown, next: () => Promise<void>) => {
    await next();
  }),
}));

const { Hono } = await import("hono");
const { reactionsRoutes } = await import("./reactions.js");
const { default: db } = await import("../../lib/db.js");
const { todayHCM } = await import("../../lib/time.js");

import type { ReactionGroup } from "@music-player/shared";
import type { AdminEnv } from "../../lib/middleware.js";

interface ToggleResponse {
  success: boolean;
  data: { reacted: boolean; reactions: ReactionGroup[] };
}

interface ListResponse {
  success: boolean;
  data: { reactions: ReactionGroup[] };
}

function createTestApp() {
  const app = new Hono<AdminEnv>();
  app.use("*", async (c, next) => {
    c.set("user", {
      slack_id: "U_REACTOR",
      display_name: "Reactor",
      avatar_url: null,
      email: null,
      is_admin: false,
      avatar_style: null,
      avatar_seed: null,
    });
    c.set("body", await c.req.json().catch(() => ({})));
    await next();
  });
  app.route("/reactions", reactionsRoutes);
  return app;
}

function insertTestUser(slackId: string, displayName: string): void {
  db.prepare(`INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)`).run(
    slackId,
    displayName,
  );
}

function insertTestSong(overrides: { added_by?: string } = {}): number {
  const today = todayHCM();
  const addedBy = overrides.added_by ?? "U_AUTHOR";
  insertTestUser(addedBy, "Author");
  const ytId = `vid_${crypto.randomUUID().slice(0, 8)}`;
  const result = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date, status) VALUES (?1, ?2, ?3, ?4, ?5, 'active')`,
    )
    .run(`https://youtube.com/watch?v=${ytId}`, ytId, "Test Song", addedBy, today);
  return Number(result.lastInsertRowid);
}

describe("POST /reactions/toggle", () => {
  let app: ReturnType<typeof createTestApp>;

  beforeEach(() => {
    insertTestUser("U_REACTOR", "Reactor");
    app = createTestApp();
  });

  it("adds a reaction and returns reacted: true", async () => {
    const songId = insertTestSong();
    const res = await app.request("/reactions/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId, emoji: "🔥" }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as ToggleResponse;
    expect(body.success).toBe(true);
    expect(body.data.reacted).toBe(true);
    expect(body.data.reactions).toEqual([{ emoji: "🔥", count: 1, user_ids: ["U_REACTOR"] }]);
  });

  it("removes a reaction on second toggle", async () => {
    const songId = insertTestSong();
    // Add
    await app.request("/reactions/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId, emoji: "🔥" }),
    });
    // Remove
    const res = await app.request("/reactions/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId, emoji: "🔥" }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as ToggleResponse;
    expect(body.data.reacted).toBe(false);
    expect(body.data.reactions).toEqual([]);
  });

  it("allows multiple different emojis per user", async () => {
    const songId = insertTestSong();
    await app.request("/reactions/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId, emoji: "🔥" }),
    });
    const res = await app.request("/reactions/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId, emoji: "❤️" }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as ToggleResponse;
    expect(body.data.reacted).toBe(true);
    expect(body.data.reactions.length).toBe(2);
  });

  it("returns 404 for non-existent song", async () => {
    const res = await app.request("/reactions/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: 99999, emoji: "🔥" }),
    });
    expect(res.status).toBe(404);
  });

  it("rejects emoji exceeding max length", async () => {
    const songId = insertTestSong();
    const longEmoji = "x".repeat(33);
    const res = await app.request("/reactions/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId, emoji: longEmoji }),
    });
    expect(res.status).toBe(400);
  });

  it("rejects empty emoji", async () => {
    const songId = insertTestSong();
    const res = await app.request("/reactions/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId, emoji: "" }),
    });
    expect(res.status).toBe(400);
  });
});

describe("POST /reactions/list", () => {
  let app: ReturnType<typeof createTestApp>;

  beforeEach(() => {
    insertTestUser("U_REACTOR", "Reactor");
    app = createTestApp();
  });

  it("returns grouped reactions for a song", async () => {
    const songId = insertTestSong();
    // Add reaction
    await app.request("/reactions/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId, emoji: "🔥" }),
    });
    const res = await app.request("/reactions/list", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as ListResponse;
    expect(body.success).toBe(true);
    expect(body.data.reactions).toEqual([{ emoji: "🔥", count: 1, user_ids: ["U_REACTOR"] }]);
  });

  it("returns empty array for song with no reactions", async () => {
    const songId = insertTestSong();
    const res = await app.request("/reactions/list", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as ListResponse;
    expect(body.data.reactions).toEqual([]);
  });
});
