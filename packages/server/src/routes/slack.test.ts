import { beforeEach, describe, expect, it } from "bun:test";
import { createHmac } from "node:crypto";

const SECRET = process.env.SLACK_SIGNING_SECRET ?? "dev-signing-secret";
const CHANNEL_ID = process.env.SLACK_MUSIC_CHANNEL_ID ?? "C0000000000";

const { default: app } = await import("../index.js");
const { default: db } = await import("../lib/db.js");
const { todayHCM } = await import("../lib/time.js");

function makeSlackRequest(
  body: Record<string, string>,
  overrides?: { timestamp?: string; signature?: string },
): Request {
  const rawBody = new URLSearchParams(body).toString();
  const timestamp = overrides?.timestamp ?? String(Math.floor(Date.now() / 1000));

  let signature = overrides?.signature ?? "";
  if (!overrides?.signature) {
    const sigBase = `v0:${timestamp}:${rawBody}`;
    signature = `v0=${createHmac("sha256", SECRET).update(sigBase).digest("hex")}`;
  }

  return new Request("http://localhost/slack/commands/add", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "x-slack-request-timestamp": timestamp,
      "x-slack-signature": signature,
    },
    body: rawBody,
  });
}

function seedUser(slackId: string, displayName: string): void {
  db.prepare("INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)").run(
    slackId,
    displayName,
  );
}

function seedSong(addedBy: string, youtubeId?: string): number {
  const ytId = youtubeId ?? `yt-${crypto.randomUUID().slice(0, 8)}`;
  const result = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date)
       VALUES (?1, ?2, ?3, ?4, ?5) RETURNING id`,
    )
    .get(`https://youtube.com/watch?v=${ytId}`, ytId, "Test Song", addedBy, todayHCM()) as {
    id: number;
  };
  return result.id;
}

describe("POST /slack/commands/add", () => {
  let userId: string;
  const userName = "testuser";

  beforeEach(() => {
    userId = `U-${crypto.randomUUID()}`;
    seedUser(userId, "Test User");
  });

  it("rejects requests with invalid signature", async () => {
    const req = makeSlackRequest(
      {
        command: "/add",
        text: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        user_id: userId,
        user_name: userName,
        channel_id: CHANNEL_ID,
      },
      { signature: "v0=invalidsignature" },
    );

    const res = await app.fetch(req);
    expect(res.status).toBe(401);
  });

  it("rejects requests from wrong channel", async () => {
    const req = makeSlackRequest({
      command: "/add",
      text: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      user_id: userId,
      user_name: userName,
      channel_id: "C9999999999",
    });

    const res = await app.fetch(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { text: string };
    expect(body.text).toContain("Please use this command in #music");
  });

  it("rejects requests from unregistered users", async () => {
    const req = makeSlackRequest({
      command: "/add",
      text: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      user_id: "U-UNKNOWN-USER",
      user_name: "unknown",
      channel_id: CHANNEL_ID,
    });

    const res = await app.fetch(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { text: string };
    expect(body.text).toContain("sign in");
  });

  it("returns usage hint when no URL provided", async () => {
    const req = makeSlackRequest({
      command: "/add",
      text: "",
      user_id: userId,
      user_name: userName,
      channel_id: CHANNEL_ID,
    });

    const res = await app.fetch(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { text: string };
    expect(body.text).toContain("/add [youtube-url]");
  });

  it("returns error for invalid YouTube URL", async () => {
    const req = makeSlackRequest({
      command: "/add",
      text: "not-a-url",
      user_id: userId,
      user_name: userName,
      channel_id: CHANNEL_ID,
    });

    const res = await app.fetch(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { text: string };
    expect(body.text).toContain("Invalid YouTube URL");
  });

  it("returns error for duplicate song", async () => {
    const ytId = crypto.randomUUID().replace(/-/g, "").slice(0, 11);
    seedSong(userId, ytId);

    const req = makeSlackRequest({
      command: "/add",
      text: `https://www.youtube.com/watch?v=${ytId}`,
      user_id: userId,
      user_name: userName,
      channel_id: CHANNEL_ID,
    });

    const res = await app.fetch(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { text: string };
    expect(body.text).toContain("already in today's queue");
  });

  it("returns error when daily limit reached", async () => {
    for (let i = 0; i < 5; i++) {
      seedSong(userId);
    }

    const req = makeSlackRequest({
      command: "/add",
      text: "https://www.youtube.com/watch?v=newvideo1234",
      user_id: userId,
      user_name: userName,
      channel_id: CHANNEL_ID,
    });

    const res = await app.fetch(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { text: string };
    expect(body.text).toContain("Daily limit reached");
  });

  it("returns error for blacklisted song", async () => {
    db.prepare(
      "INSERT OR IGNORE INTO blacklisted_songs (youtube_id, title, blocked_by) VALUES (?1, ?2, ?3)",
    ).run("blkVid12345", "Blocked Song", userId);

    const req = makeSlackRequest({
      command: "/add",
      text: "https://www.youtube.com/watch?v=blkVid12345",
      user_id: userId,
      user_name: userName,
      channel_id: CHANNEL_ID,
    });

    const res = await app.fetch(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { text: string };
    expect(body.text).toContain("blacklisted");
  });
});
