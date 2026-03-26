# Deploy SilentiumFM with Docker

## Prerequisites

- VPS with Docker and Docker Compose
- A domain pointing to your server
- A reverse proxy handling SSL

## 1. Clone

```bash
git clone <your-repo-url> music-player
cd music-player
```

## 2. Create `.env`

```bash
cp .env.example .env
```

Edit `.env`:

```env
# --- Required ---
INTERNAL_API_SECRET=<random-string>
SERVER_INTERNAL_URL=http://localhost:3001
DATABASE_PATH=./data/music-player.db
SESSION_SECRET=<random-string>
WEB_APP_URL=https://yourdomain.com

# --- Slack OAuth ---
SLACK_CLIENT_ID=<from-slack-app>
SLACK_CLIENT_SECRET=<from-slack-app>
SLACK_REDIRECT_URI=https://yourdomain.com/auth/callback
ADMIN_SLACK_ID=<your-slack-user-id>

# --- Build-time ---
VITE_SLACK_CLIENT_ID=<same-as-SLACK_CLIENT_ID>
VITE_SLACK_REDIRECT_URI=https://yourdomain.com/auth/callback

# --- Optional ---
SLACK_SIGNING_SECRET=<from-slack-app>
SLACK_BOT_TOKEN=xoxb-<from-slack-app>
SLACK_MUSIC_CHANNEL_ID=<channel-id>
YOUTUBE_API_KEY=<your-key>
```

## 3. Set up Slack App

1. Go to https://api.slack.com/apps → **Create New App** → **From scratch**
2. **OAuth & Permissions** → add redirect URL: `https://yourdomain.com/auth/callback`
3. **User Token Scopes** → add `identity.basic`, `identity.avatar`
4. Install to workspace
5. **Basic Information** → **App Credentials** → copy **Client ID** and **Client Secret** into `.env`

### Optional: Slack bot

1. **Bot Token Scopes**: `chat:write`, `channels:read`, `channels:join`, `users:read`
2. **Event Subscriptions** → enable, URL: `https://yourdomain.com/slack/events`
3. Subscribe to: `message.channels`, `app_mention`
4. Reinstall app, copy **Bot Token** and **Signing Secret** into `.env`
5. `/invite @your-bot-name` in your music channel

## 4. Run

```bash
docker compose up -d --build
```

## 5. Verify

```bash
curl https://yourdomain.com/health
```

## Updating

```bash
git pull
docker compose up -d --build
```
