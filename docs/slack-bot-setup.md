# Slack Bot Setup Guide

## 1. Create a Slack App

1. Go to https://api.slack.com/apps
2. Click **"Create New App"** → **"From scratch"**
3. Enter an app name and select your workspace
4. Click **"Create App"**

---

## 2. Configure Bot Permissions

1. In your app settings, go to **"OAuth & Permissions"**
2. Under **"Bot Token Scopes"**, add required scopes:

| Scope | Purpose |
|---|---|
| `chat:write` | Send messages |
| `channels:read` | View public channels |
| `channels:join` | Join public channels |
| `channels:manage` | Invite bot to channels |
| `groups:write` | Join/manage private channels |
| `app_mentions:read` | Respond to @mentions |
| `im:write` | Send direct messages |
| `users:read` | Look up user info |

Add only the scopes your bot actually needs.

---

## 3. Enable Bot User

1. Go to **"App Home"**
2. Under **"Your App's Presence in Slack"**:
   - Set a display name and username
   - Toggle **"Always Show My Bot as Online"** if desired
   - Enable **"Allow users to send messages from the messages tab"**

---

## 4. Set Up Event Subscriptions

1. Go to **"Event Subscriptions"**
2. Toggle **"Enable Events"**
3. Enter your Request URL: `https://your-server.com/slack/events`
   - Slack will send a challenge request — your server must respond to verify
4. Under **"Subscribe to Bot Events"**, add:
   - `message.channels` — messages in channels
   - `message.im` — direct messages
   - `app_mention` — when bot is @mentioned
5. Click **"Save Changes"**

---

## 5. Set Up Slash Commands (optional)

1. Go to **"Slash Commands"**
2. Click **"Create New Command"**
3. Fill in:
   - **Command**: `/your-command`
   - **Request URL**: `https://your-server.com/slack/commands`
   - **Short Description**: what the command does
4. Click **"Save"**

---

## 6. Enable Socket Mode (optional, for local dev)

Socket Mode lets your bot receive events without a public URL — useful for development.

1. Go to **"Socket Mode"**
2. Toggle **"Enable Socket Mode"**
3. Create an App-Level Token with scope `connections:write`
4. Save the token (starts with `xapp-`)

---

## 7. Install to Workspace

1. Go to **"OAuth & Permissions"**
2. Click **"Install to Workspace"**
3. Review and click **"Allow"**
4. Copy the **Bot User OAuth Token** (starts with `xoxb-`)

---

## 8. Collect Credentials

Save these to your `.env` file:

```env
SLACK_BOT_TOKEN=xoxb-...          # OAuth & Permissions → Bot User OAuth Token
SLACK_SIGNING_SECRET=...          # Basic Information → App Credentials → Signing Secret
SLACK_APP_TOKEN=xapp-...          # Basic Information → App-Level Tokens (Socket Mode only)
```

### Finding Your Slack Team ID

The Team ID (starts with `T`) is required for `VITE_SLACK_TEAM_ID` to lock OAuth login to a specific workspace.

**Method 1 — Slack web URL**

1. Open Slack in your browser: `https://app.slack.com`
2. Select your workspace from the left sidebar
3. Look at the URL — it will contain your Team ID:
   ```
   https://app.slack.com/client/T0XXXXXXX/...
                                 ^^^^^^^^^^
                                 This is your Team ID
   ```

**Method 2 — Slack API app dashboard**

1. Go to https://api.slack.com/apps and open your app
2. Click **"Basic Information"**
3. Under **"App Credentials"**, you'll see **"Verification Token"** — next to the workspace name is your Team ID

**Method 3 — Slack workspace settings**

1. In Slack desktop or web app, click your workspace name (top-left)
2. Go to **"Settings & administration"** → **"Workspace settings"**
3. The URL will be: `https://silenteer.slack.com/admin` — your Team ID appears in the page source or URL as `T0XXXXXXX`

**Method 4 — Using the Slack API (if you have a bot token)**

```bash
curl -H "Authorization: Bearer xoxb-your-bot-token" \
  https://slack.com/api/auth.test
```

The response includes `"team_id": "T0XXXXXXX"`.

Once you have it, add to your `.env`:

```env
VITE_SLACK_TEAM_ID=T0XXXXXXX
```

---

## 9. Install Dependencies

```bash
# Using npm
npm install @slack/bolt

# Using pnpm
pnpm add @slack/bolt

# Using bun
bun add @slack/bolt
```

---

## 10. Basic Bot Setup (HTTP mode)

```typescript
import { App } from '@slack/bolt';

const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  signingSecret: process.env.SLACK_SIGNING_SECRET,
});

// Respond to @mentions
app.event('app_mention', async ({ event, say }) => {
  await say(`Hello <@${event.user}>!`);
});

// Respond to messages containing "hello"
app.message('hello', async ({ message, say }) => {
  if (message.subtype === undefined) {
    await say(`Hi <@${message.user}>!`);
  }
});

// Handle slash command
app.command('/your-command', async ({ command, ack, respond }) => {
  await ack();
  await respond(`You ran: ${command.text}`);
});

(async () => {
  await app.start(3000);
  console.log('Slack bot running on port 3000');
})();
```

---

## 11. Basic Bot Setup (Socket Mode)

```typescript
import { App } from '@slack/bolt';

const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  signingSecret: process.env.SLACK_SIGNING_SECRET,
  socketMode: true,
  appToken: process.env.SLACK_APP_TOKEN,
});

app.event('app_mention', async ({ event, say }) => {
  await say(`Hello <@${event.user}>!`);
});

(async () => {
  await app.start();
  console.log('Slack bot running in Socket Mode');
})();
```

---

## 12. Add Bot to a Channel

### Via Slack UI

1. Open the channel
2. Click the channel name → **"Integrations"** tab
3. Click **"Add an App"** → search for your bot → **"Add"**

### Via Slash Command

```
/invite @your-bot-name
```

### Programmatically

```typescript
await app.client.conversations.invite({
  token: process.env.SLACK_BOT_TOKEN,
  channel: 'CHANNEL_ID',   // e.g. C1234567890
  users: 'BOT_USER_ID',    // your bot's user ID
});
```

To find the channel ID: right-click a channel in Slack → **"View channel details"** → scroll to the bottom.

---

## 13. Local Development with ngrok

If not using Socket Mode, expose your local server with ngrok:

```bash
# Install ngrok
npm install -g ngrok

# Expose port 3000
ngrok http 3000
```

Copy the `https://xxxx.ngrok.io` URL and set it as your Request URL in:
- Event Subscriptions
- Slash Commands
- Interactivity & Shortcuts

---

## 14. Sending Messages Programmatically

```typescript
// Post to a channel
await app.client.chat.postMessage({
  token: process.env.SLACK_BOT_TOKEN,
  channel: '#general',
  text: 'Hello from the bot!',
});

// Post with Block Kit (rich formatting)
await app.client.chat.postMessage({
  token: process.env.SLACK_BOT_TOKEN,
  channel: '#general',
  blocks: [
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: '*Hello!* This is a rich message.',
      },
    },
  ],
});
```

---

## Troubleshooting

| Issue | Fix |
|---|---|
| Bot not receiving events | Verify Request URL is reachable and returns 200 |
| `missing_scope` error | Add the required scope in OAuth & Permissions and reinstall |
| Bot not in channel | Invite bot via `/invite @bot` or programmatically |
| Signature verification failed | Check `SLACK_SIGNING_SECRET` is correct |
| Events firing twice | Ensure you call `ack()` immediately in all handlers |
