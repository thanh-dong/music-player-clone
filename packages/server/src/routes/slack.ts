import { DAILY_SONG_LIMIT } from "@music-player/shared";
import { Hono } from "hono";
import { addSongCore } from "../lib/add-song.js";
import {
  SLACK_BOT_TOKEN,
  SLACK_MUSIC_CHANNEL_ID,
  SLACK_SIGNING_SECRET,
  WEB_APP_URL,
} from "../lib/config.js";
import db from "../lib/db.js";
import { verifySlackSignature } from "../lib/slack-verify.js";

interface SlackUser {
  slack_id: string;
  display_name: string;
}

const app = new Hono();

function slackEphemeral(text: string): Response {
  return new Response(JSON.stringify({ response_type: "ephemeral", text }), {
    headers: { "Content-Type": "application/json" },
  });
}

async function postToChannel(text: string): Promise<void> {
  await fetch("https://slack.com/api/chat.postMessage", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${SLACK_BOT_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      channel: SLACK_MUSIC_CHANNEL_ID,
      text,
    }),
  });
}

app.post("/commands/add", async (c) => {
  // Read raw body for signature verification
  const rawBody = await c.req.text();

  // Handle url_verification challenge sent by Slack when configuring the endpoint
  const contentType = c.req.header("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const json = JSON.parse(rawBody) as { type?: string; challenge?: string };
    if (json.type === "url_verification") {
      return c.json({ challenge: json.challenge });
    }
  }

  // Verify Slack signature
  const timestamp = c.req.header("x-slack-request-timestamp") ?? null;
  const signature = c.req.header("x-slack-signature") ?? null;
  if (!verifySlackSignature(SLACK_SIGNING_SECRET, signature, timestamp, rawBody)) {
    const age = timestamp ? Math.abs(Date.now() / 1000 - Number(timestamp)) : null;
    console.error("[slack] sig verify failed", {
      hasSecret: !!SLACK_SIGNING_SECRET,
      secretLen: SLACK_SIGNING_SECRET.length,
      timestamp,
      ageSeconds: age,
      signature: signature?.slice(0, 20),
    });
    return c.json({ error: "Invalid request signature" }, 401);
  }

  // Parse form-encoded body
  const params = new URLSearchParams(rawBody);
  const channelId = params.get("channel_id") ?? "";
  const userId = params.get("user_id") ?? "";
  const text = (params.get("text") ?? "").trim();

  // Check channel
  if (channelId !== SLACK_MUSIC_CHANNEL_ID) {
    return slackEphemeral("Please use this command in #music");
  }

  // Look up user by slack_id
  const user = db
    .prepare(
      "SELECT slack_id, COALESCE(alias_name, display_name) AS display_name FROM users WHERE slack_id = ?1",
    )
    .get(userId) as SlackUser | null;
  if (!user) {
    return slackEphemeral(`Please sign in at ${WEB_APP_URL} first to use this command`);
  }

  // Validate URL provided
  if (!text) {
    return slackEphemeral("Usage: `/add [youtube-url]`");
  }

  // Add the song using shared core logic
  const result = await addSongCore(user.slack_id, { youtube_url: text });

  if (!result.success) {
    return slackEphemeral(`Error: ${result.error}`);
  }

  // Post public message to #music (fire-and-forget)
  postToChannel(`*${result.song.title}* was added by <@${userId}>`).catch(() => {
    // Silently ignore Slack API errors for channel message
  });

  // Ephemeral response to user
  return slackEphemeral(
    `Added *${result.song.title}* to today's playlist! (You've added ${result.todayCount}/${DAILY_SONG_LIMIT} songs today)`,
  );
});

export { app as slackRoutes };
