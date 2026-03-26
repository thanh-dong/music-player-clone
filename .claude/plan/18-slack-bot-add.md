# Slack Bot `/add` Command Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Implement the `/add` Slack slash command so users can submit YouTube URLs directly from Slack's `#music` channel without opening the web app.

**Architecture:** A new public Hono sub-app (`slack.ts`) mounted at `/slack` on the main server app. The route `POST /slack/commands/add` receives Slack's form-encoded webhook, verifies the request signature via HMAC-SHA256, looks up the user by `slack_id`, runs the same song validation logic (daily limit, blacklist, duplicate, oEmbed), inserts the song, sends an ephemeral response to the user, and posts a public message to `#music` via the Slack Web API.

**Tech Stack:** Hono (server framework), bun:sqlite (database), Slack Web API (`chat.postMessage`), Node crypto (`createHmac`, `timingSafeEqual`)

---

## Task 1: Add Constants and Config

**Files:**
- Modify: `packages/shared/src/constants.ts`
- Modify: `packages/server/src/lib/config.ts`
- Modify: `.env.example`

**Step 1: Add constants**

Add to `packages/shared/src/constants.ts`:

```typescript
export const SLACK_SIGNATURE_MAX_AGE_SECONDS = 300;
```

**Step 2: Add config exports**

Add to `packages/server/src/lib/config.ts`:

```typescript
export const SLACK_SIGNING_SECRET = requireEnv("SLACK_SIGNING_SECRET");
export const SLACK_BOT_TOKEN = requireEnv("SLACK_BOT_TOKEN");
export const SLACK_MUSIC_CHANNEL_ID = requireEnv("SLACK_MUSIC_CHANNEL_ID");
```

**Step 3: Add env vars to `.env.example`**

Append under the existing `# --- Slack OAuth ---` section:

```
# --- Slack Bot ---
SLACK_SIGNING_SECRET=
SLACK_BOT_TOKEN=              # xoxb-... bot token for posting messages
SLACK_MUSIC_CHANNEL_ID=       # ID of the #music channel
```

**Step 4: Add env vars to `.env`**

Add the same three variables to `.env` (with empty or placeholder values so the server doesn't crash during development):

```
SLACK_SIGNING_SECRET=dev-signing-secret
SLACK_BOT_TOKEN=xoxb-dev-token
SLACK_MUSIC_CHANNEL_ID=C0000000000
```

**Step 5: Commit**

```bash
git add packages/shared/src/constants.ts packages/server/src/lib/config.ts .env.example .env
git commit -m "feat(slack): add config for Slack signing secret, bot token, and music channel ID"
```

---

## Task 2: Extract `addSongCore` from `internal.ts`

The existing add-song logic in `internal.ts` (lines 660-743) is tightly coupled to the internal API auth flow. We need the same validation + insert + side-effects logic callable from the Slack command handler. Extract it into a shared service function.

**Files:**
- Create: `packages/server/src/lib/add-song.ts`
- Modify: `packages/server/src/routes/internal.ts`

**Step 1: Create `packages/server/src/lib/add-song.ts`**

```typescript
import type { Song } from "@music-player/shared";
import { DAILY_SONG_LIMIT, POINTS_SONG_SUBMITTED } from "@music-player/shared";
import { checkAchievements } from "./achievements.js";
import {
  broadcastQueueUpdated,
  broadcastSongAdded,
  getRankedSongs,
  scheduleDebouncedLeaderboardBroadcast,
} from "./broadcast.js";
import db from "./db.js";
import { awardPoints } from "./points.js";
import { todayHCM } from "./time.js";

export interface AddSongInput {
  youtube_url: string;
  genre?: string;
}

export type AddSongResult =
  | { success: true; song: Song; todayCount: number }
  | { success: false; error: string; status: 400 | 409 };

function extractYoutubeId(url: string): string | null {
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{11})/,
  ];
  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match) return match[1];
  }
  return null;
}

export async function addSongCore(
  slackId: string,
  input: AddSongInput,
): Promise<AddSongResult> {
  const youtubeId = extractYoutubeId(input.youtube_url);
  if (!youtubeId) {
    return { success: false, error: "Invalid YouTube URL", status: 400 };
  }

  const today = todayHCM();

  // Check daily limit
  const countRow = db
    .prepare("SELECT COUNT(*) as count FROM songs WHERE added_by = ?1 AND date = ?2")
    .get(slackId, today) as { count: number };
  if (countRow.count >= DAILY_SONG_LIMIT) {
    return { success: false, error: "Daily limit reached", status: 409 };
  }

  // Check blacklisted songs
  const blacklisted = db
    .prepare("SELECT youtube_id FROM blacklisted_songs WHERE youtube_id = ?1")
    .get(youtubeId) as { youtube_id: string } | null;
  if (blacklisted) {
    return { success: false, error: "This song has been blacklisted", status: 409 };
  }

  // Check blocked genres (if genre provided)
  if (input.genre) {
    const blockedGenre = db
      .prepare("SELECT genre FROM blocked_genres WHERE LOWER(genre) = LOWER(?1)")
      .get(input.genre) as { genre: string } | null;
    if (blockedGenre) {
      return { success: false, error: "Songs of this genre are not allowed", status: 409 };
    }
  }

  // Check duplicate for today
  const duplicate = db
    .prepare("SELECT id FROM songs WHERE youtube_id = ?1 AND date = ?2")
    .get(youtubeId, today) as { id: number } | null;
  if (duplicate) {
    return { success: false, error: "Song already in today's queue", status: 409 };
  }

  // Fetch oEmbed metadata
  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(input.youtube_url)}&format=json`;
  let title: string;
  let thumbnailUrl: string;
  try {
    const res = await fetch(oembedUrl);
    if (!res.ok) {
      return { success: false, error: "Video not found or unavailable", status: 400 };
    }
    const json = (await res.json()) as { title?: string; thumbnail_url?: string };
    if (!json.title || !json.thumbnail_url) {
      return { success: false, error: "Video not found or unavailable", status: 400 };
    }
    title = json.title;
    thumbnailUrl = json.thumbnail_url;
  } catch {
    return { success: false, error: "Failed to fetch video metadata", status: 400 };
  }

  // Insert song
  const song = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, thumbnail_url, added_by, date)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       RETURNING *`,
    )
    .get(input.youtube_url, youtubeId, title, thumbnailUrl, slackId, today) as Song;

  awardPoints(slackId, POINTS_SONG_SUBMITTED, "song_submitted", String(song.id));
  checkAchievements("song_submitted", slackId);
  scheduleDebouncedLeaderboardBroadcast();

  broadcastSongAdded(song);
  broadcastQueueUpdated(getRankedSongs());

  return { success: true, song, todayCount: countRow.count + 1 };
}
```

**Step 2: Refactor `internal.ts` to use `addSongCore`**

Replace the existing add-song handler (lines 653-743) in `packages/server/src/routes/internal.ts`. Remove the `extractYoutubeId` function from `internal.ts` (lines 89-98) since it now lives in `add-song.ts`.

The add-song handler becomes:

```typescript
import { addSongCore } from "../lib/add-song.js";
import type { AddSongInput } from "../lib/add-song.js";

// ... (existing code)

const addSongSchema = z.object({
  youtube_url: z.string().url("Invalid YouTube URL"),
  genre: z.string().optional(),
});

app.use("/songs/add", authMiddleware);

app.post("/songs/add", async (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(addSongSchema, body, c);
  if (error) return error;

  const result = await addSongCore(user.slack_id, data);
  if (!result.success) {
    return c.json({ success: false, error: result.error }, result.status);
  }

  return c.json({ success: true, data: result.song });
});
```

**Step 3: Run existing tests to confirm nothing broke**

Run: `bun test packages/server/src`
Expected: All existing tests still pass.

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors.

**Step 5: Commit**

```bash
git add packages/server/src/lib/add-song.ts packages/server/src/routes/internal.ts
git commit -m "refactor(server): extract addSongCore into shared service for reuse by Slack command"
```

---

## Task 3: Create Slack Signature Verification Utility

**Files:**
- Create: `packages/server/src/lib/slack-verify.ts`
- Create: `packages/server/src/lib/slack-verify.test.ts`

**Step 1: Write the failing test**

Create `packages/server/src/lib/slack-verify.test.ts`:

```typescript
import { createHmac } from "node:crypto";
import { describe, expect, it } from "bun:test";
import { verifySlackSignature } from "./slack-verify.js";

const SECRET = "test-signing-secret";

function makeSignature(timestamp: string, body: string): string {
  const sigBase = `v0:${timestamp}:${body}`;
  return "v0=" + createHmac("sha256", SECRET).update(sigBase).digest("hex");
}

describe("verifySlackSignature", () => {
  it("returns true for a valid signature", () => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const body = "command=/add&text=https://youtube.com/watch?v=abc";
    const signature = makeSignature(timestamp, body);

    expect(verifySlackSignature(SECRET, signature, timestamp, body)).toBe(true);
  });

  it("returns false for an invalid signature", () => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const body = "command=/add&text=https://youtube.com/watch?v=abc";

    expect(verifySlackSignature(SECRET, "v0=invalidsig", timestamp, body)).toBe(false);
  });

  it("returns false for a stale timestamp (> 5 minutes old)", () => {
    const staleTimestamp = String(Math.floor(Date.now() / 1000) - 400);
    const body = "command=/add&text=https://youtube.com/watch?v=abc";
    const signature = makeSignature(staleTimestamp, body);

    expect(verifySlackSignature(SECRET, signature, staleTimestamp, body)).toBe(false);
  });

  it("returns false for missing signature", () => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    expect(verifySlackSignature(SECRET, null, timestamp, "body")).toBe(false);
  });

  it("returns false for missing timestamp", () => {
    expect(verifySlackSignature(SECRET, "v0=abc", null, "body")).toBe(false);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `bun test packages/server/src/lib/slack-verify.test.ts`
Expected: FAIL (module not found)

**Step 3: Write the implementation**

Create `packages/server/src/lib/slack-verify.ts`:

```typescript
import { createHmac, timingSafeEqual } from "node:crypto";
import { SLACK_SIGNATURE_MAX_AGE_SECONDS } from "@music-player/shared";

export function verifySlackSignature(
  signingSecret: string,
  signature: string | null,
  timestamp: string | null,
  body: string,
): boolean {
  if (!signature || !timestamp) return false;

  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (age > SLACK_SIGNATURE_MAX_AGE_SECONDS) return false;

  const sigBase = `v0:${timestamp}:${body}`;
  const expected =
    "v0=" + createHmac("sha256", signingSecret).update(sigBase).digest("hex");

  if (signature.length !== expected.length) return false;

  return timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}
```

**Step 4: Run test to verify it passes**

Run: `bun test packages/server/src/lib/slack-verify.test.ts`
Expected: All 5 tests PASS.

**Step 5: Commit**

```bash
git add packages/server/src/lib/slack-verify.ts packages/server/src/lib/slack-verify.test.ts
git commit -m "feat(server): add Slack request signature verification utility"
```

---

## Task 4: Create Slack Route Sub-App (`POST /slack/commands/add`)

**Files:**
- Create: `packages/server/src/routes/slack.ts`
- Modify: `packages/server/src/index.ts` (mount the sub-app)

**Step 1: Write the route handler**

Create `packages/server/src/routes/slack.ts`:

```typescript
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

  // Verify Slack signature
  const timestamp = c.req.header("x-slack-request-timestamp") ?? null;
  const signature = c.req.header("x-slack-signature") ?? null;
  if (!verifySlackSignature(SLACK_SIGNING_SECRET, signature, timestamp, rawBody)) {
    return c.json({ error: "Invalid request signature" }, 401);
  }

  // Parse form-encoded body
  const params = new URLSearchParams(rawBody);
  const channelId = params.get("channel_id") ?? "";
  const userId = params.get("user_id") ?? "";
  const userName = params.get("user_name") ?? "";
  const text = (params.get("text") ?? "").trim();

  // Check channel
  if (channelId !== SLACK_MUSIC_CHANNEL_ID) {
    return slackEphemeral("Please use this command in #music");
  }

  // Look up user by slack_id
  const user = db
    .prepare("SELECT slack_id, display_name FROM users WHERE slack_id = ?1")
    .get(userId) as SlackUser | null;
  if (!user) {
    return slackEphemeral(
      `Please sign in at ${WEB_APP_URL} first to use this command`,
    );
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

  // Post public message to #music (fire-and-forget, don't block ephemeral response)
  postToChannel(
    `🎵 *${result.song.title}* was added by <@${userId}>`,
  ).catch(() => {
    // Silently ignore Slack API errors for channel message
  });

  // Ephemeral response to user
  return slackEphemeral(
    `✅ Added *${result.song.title}* to today's playlist! (You've added ${result.todayCount}/${DAILY_SONG_LIMIT} songs today)`,
  );
});

export { app as slackRoutes };
```

**Step 2: Mount the sub-app in `packages/server/src/index.ts`**

Add the import and route mount:

```typescript
import { slackRoutes } from "./routes/slack.js";

// ... existing routes ...
app.route("/slack", slackRoutes);
```

The final `index.ts` should have:
```typescript
app.route("/internal", internalRoutes);
app.route("/slack", slackRoutes);
```

**Step 3: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors.

**Step 4: Commit**

```bash
git add packages/server/src/routes/slack.ts packages/server/src/index.ts
git commit -m "feat(slack): add /slack/commands/add route for Slack slash command"
```

---

## Task 5: Write Integration Tests for `/slack/commands/add`

**Files:**
- Create: `packages/server/src/routes/slack.test.ts`

**Step 1: Write the test file**

Create `packages/server/src/routes/slack.test.ts`:

```typescript
import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it } from "bun:test";

const SECRET = process.env.SLACK_SIGNING_SECRET ?? "dev-signing-secret";
const CHANNEL_ID = process.env.SLACK_MUSIC_CHANNEL_ID ?? "C0000000000";

const { default: app } = await import("../index.js");

function makeSlackRequest(
  body: Record<string, string>,
  overrides?: { timestamp?: string; signature?: string; skipSignature?: boolean },
): Request {
  const rawBody = new URLSearchParams(body).toString();
  const timestamp = overrides?.timestamp ?? String(Math.floor(Date.now() / 1000));

  let signature = overrides?.signature ?? "";
  if (!overrides?.skipSignature && !overrides?.signature) {
    const sigBase = `v0:${timestamp}:${rawBody}`;
    signature = "v0=" + createHmac("sha256", SECRET).update(sigBase).digest("hex");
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

async function createUser(slackId: string, displayName: string): Promise<void> {
  const { default: db } = await import("../lib/db.js");
  db.prepare("INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)").run(
    slackId,
    displayName,
  );
}

async function seedSong(addedBy: string, youtubeId?: string): Promise<number> {
  const { default: db } = await import("../lib/db.js");
  const { todayHCM } = await import("../lib/time.js");
  const ytId = youtubeId ?? `yt-${crypto.randomUUID().slice(0, 8)}`;
  const result = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date)
       VALUES (?1, ?2, ?3, ?4, ?5) RETURNING id`,
    )
    .get(
      `https://youtube.com/watch?v=${ytId}`,
      ytId,
      "Test Song",
      addedBy,
      todayHCM(),
    ) as { id: number };
  return result.id;
}

describe("POST /slack/commands/add", () => {
  const userId = `U-${crypto.randomUUID()}`;
  const userName = "testuser";

  beforeEach(async () => {
    await createUser(userId, "Test User");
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
    const ytId = "dQw4w9WgXcQ";
    await seedSong(userId, ytId);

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
    // Seed 5 songs (DAILY_SONG_LIMIT)
    for (let i = 0; i < 5; i++) {
      await seedSong(userId);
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
    const { default: db } = await import("../lib/db.js");
    db.prepare(
      "INSERT OR IGNORE INTO blacklisted_songs (youtube_id, title, blocked_by) VALUES (?1, ?2, ?3)",
    ).run("blockedVidXYZ", "Blocked Song", userId);

    const req = makeSlackRequest({
      command: "/add",
      text: "https://www.youtube.com/watch?v=blockedVidXYZ",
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
```

**Step 2: Run the tests**

Run: `bun test packages/server/src/routes/slack.test.ts`
Expected: All tests pass. The tests that hit validation errors (invalid URL, duplicate, daily limit, blacklist) will succeed because they fail before the oEmbed fetch. The "invalid YouTube URL" test will also pass since `not-a-url` won't match the YouTube regex.

**Step 3: Commit**

```bash
git add packages/server/src/routes/slack.test.ts
git commit -m "test(slack): add integration tests for /slack/commands/add"
```

---

## Task 6: Final Verification

**Step 1: Run full test suite**

Run: `bun test packages/server/src`
Expected: All tests pass (existing + new).

**Step 2: Type-check all packages**

Run: `pnpm -r typecheck`
Expected: No type errors.

**Step 3: Lint all packages**

Run: `pnpm lint`
Expected: No lint errors. If there are fixable issues, run `pnpm lint:fix`.

**Step 4: Commit any fixes if needed**

---

## Files Summary

| Action | File |
|--------|------|
| Modify | `packages/shared/src/constants.ts` |
| Modify | `packages/server/src/lib/config.ts` |
| Modify | `.env.example` |
| Modify | `.env` |
| Create | `packages/server/src/lib/add-song.ts` |
| Modify | `packages/server/src/routes/internal.ts` |
| Create | `packages/server/src/lib/slack-verify.ts` |
| Create | `packages/server/src/lib/slack-verify.test.ts` |
| Create | `packages/server/src/routes/slack.ts` |
| Modify | `packages/server/src/index.ts` |
| Create | `packages/server/src/routes/slack.test.ts` |

## Key Design Decisions

1. **Extract `addSongCore`** — Instead of duplicating add-song validation, we extract the core logic into a reusable service function. Both the internal API route and Slack command use the same function, ensuring consistent behavior (DRY).

2. **Public route (not under `/internal`)** — Slack sends webhooks directly to the server, so the route must be publicly reachable. We mount at `/slack` instead of `/internal`. Request integrity is ensured by HMAC signature verification.

3. **Ephemeral + public message pattern** — The handler returns an ephemeral JSON response (only visible to the command user), then fire-and-forgets a `chat.postMessage` call to post the public announcement in `#music`. This keeps the response within Slack's 3-second deadline.

4. **No genre support from Slack** — The slash command only takes a YouTube URL. Genre is not passed from Slack (would complicate the UX). The `genre` field remains optional in `addSongCore`.

5. **Signature verification as a standalone utility** — Separated into its own module (`slack-verify.ts`) with dedicated unit tests, since it involves cryptographic operations that should be tested in isolation.
