# Task 16 — Slack Bot: /add Command

**Phase:** 3 — Slack Bot
**Depends on:** Phase 1 complete (especially 04-add-song)
**Blocks:** 17 (slack-bot-notifications)

---

## Goal

Implement the `/add` Slack slash command in the `#music` channel. Users can submit YouTube URLs directly from Slack without opening the web app.

---

## Slack App Setup (additions to task 02's app)

1. In Slack app settings → Slash Commands → Create New Command:
   - Command: `/add`
   - Request URL: `https://{your-domain}/slack/commands/add`
   - Description: "Add a song to today's playlist"
   - Usage hint: `[youtube-url]`
2. Reinstall app to workspace after adding command

---

## Environment Variables

```
SLACK_SIGNING_SECRET=     # from Slack app settings, for request verification
SLACK_BOT_TOKEN=          # xoxb-... bot token for posting messages
SLACK_MUSIC_CHANNEL_ID=   # ID of the #music channel
```

---

## Server Route

### `POST /slack/commands/add` (packages/server/src/routes/slack.ts)

Slack sends form-encoded body:
```
command=/add
text=https://www.youtube.com/watch?v=...
user_id=U0123456789
user_name=john
channel_id=C0123456789
```

**Handler logic:**
1. Verify Slack request signature (HMAC-SHA256 with `SLACK_SIGNING_SECRET`)
2. Check channel: if `channel_id !== SLACK_MUSIC_CHANNEL_ID` → respond "Please use this command in #music"
3. Look up user by `slack_id` in `users` table — must exist (must have logged in via web first)
   - If user not found: respond "Please sign in at {web_url} first to use this command"
4. Extract YouTube URL from `text`
5. Run same validation as web add song (oEmbed, limit, duplicate, blacklist)
6. On success: insert song, respond with ephemeral message:
   ```
   ✅ Added *{title}* to today's playlist! (You've added {n}/5 songs today)
   ```
7. Also post to #music channel (non-ephemeral):
   ```
   🎵 *{title}* was added by @{user_name}
   ```
8. On error: respond with ephemeral error message

**Slack response format:** Respond within 3 seconds (Slack requirement). Use `response_type: "ephemeral"` for personal feedback, then post public message separately via Slack API.

---

## Slack Signature Verification

```typescript
import { createHmac, timingSafeEqual } from 'crypto'

function verifySlackRequest(req: Request, body: string): boolean {
  const timestamp = req.headers.get('x-slack-request-timestamp')
  const signature = req.headers.get('x-slack-signature')

  // Reject if timestamp is > 5 minutes old (replay attack prevention)
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false

  const sigBase = `v0:${timestamp}:${body}`
  const expected = 'v0=' + createHmac('sha256', process.env.SLACK_SIGNING_SECRET!)
    .update(sigBase).digest('hex')

  return timingSafeEqual(Buffer.from(signature!), Buffer.from(expected))
}
```

---

## Acceptance Criteria

- [ ] `/add [url]` in #music adds song to today's queue
- [ ] User gets ephemeral confirmation with song title and remaining count
- [ ] Public message posted to #music showing who added what
- [ ] Using command in wrong channel gives friendly error
- [ ] User not signed in via web gets helpful error with sign-in URL
- [ ] Daily limit enforced (same as web)
- [ ] Blacklisted/duplicate songs return appropriate error
- [ ] Slack signature verified (invalid requests rejected)
- [ ] `pnpm -r typecheck` passes
