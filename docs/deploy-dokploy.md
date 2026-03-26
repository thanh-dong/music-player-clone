# Deploy SilentiumFM to Dokploy

Dokploy is a self-hosted PaaS. This guide uses the Dokploy-specific compose file (`docker-compose.dokploy.yml`) which relies on Traefik for TLS termination — no self-signed certs inside the container.

## Prerequisites

- A running Dokploy instance (see [dokploy.com](https://dokploy.com))
- Your code pushed to a Git repo (GitHub, GitLab, Gitea, etc.)
- A domain pointing to your Dokploy server (e.g. `music.example.com`)

## 1. Create the Project

1. Log into your Dokploy dashboard
2. Click **Create Project** → name it (e.g. "SilentiumFM")
3. Inside the project, click **Create Service** → choose **Compose**
4. Connect your Git repository and select the branch (e.g. `main`)
5. Set **Compose Path** to `docker-compose.dokploy.yml`

## 2. Configure Environment Variables

In the service's **Environment** tab, add:

```env
# --- Required ---
INTERNAL_API_SECRET=<random-string>
SERVER_INTERNAL_URL=http://127.0.0.1:3001
DATABASE_PATH=./data/music-player.db
SESSION_SECRET=<random-string>
WEB_APP_URL=https://music.example.com

# --- Slack OAuth ---
SLACK_CLIENT_ID=<from-slack-app>
SLACK_CLIENT_SECRET=<from-slack-app>
SLACK_REDIRECT_URI=https://music.example.com/auth/callback
ADMIN_SLACK_ID=<your-slack-user-id>

# --- Build-time (Vite) ---
VITE_SLACK_CLIENT_ID=<same-as-SLACK_CLIENT_ID>
VITE_SLACK_REDIRECT_URI=https://music.example.com/auth/callback
VITE_SERVER_URL=https://music.example.com

# --- Optional: Slack Bot ---
SLACK_SIGNING_SECRET=<from-slack-app>
SLACK_BOT_TOKEN=xoxb-<from-slack-app>
SLACK_MUSIC_CHANNEL_ID=<channel-id>

# --- Optional: YouTube API ---
YOUTUBE_API_KEY=<your-key>
```

Replace `music.example.com` with your actual domain.

## 3. Configure Domain

1. Go to the service's **Domains** tab
2. Click **Add Domain**
3. Enter your domain (e.g. `music.example.com`)
4. Set container port to `3000`
5. Enable HTTPS — Dokploy's Traefik auto-provisions a Let's Encrypt certificate

## 4. Set Up Slack App

Follow the same Slack setup as the [general deploy guide](./deploy.md#3-set-up-slack-app), but use your Dokploy domain for all URLs:

- OAuth redirect URL: `https://music.example.com/auth/callback`
- Event subscriptions URL: `https://music.example.com/slack/events`

## 5. Deploy

Click **Deploy** in Dokploy. It will:

1. Clone your repo
2. Build the Docker image from `Dockerfile`
3. Start the container using `docker-compose.dokploy.yml`
4. Mount the HTTP-only nginx config and simplified entrypoint (no TLS inside container)
5. Route traffic through Traefik with automatic HTTPS

## 6. Verify

Visit `https://music.example.com/health` — you should get a healthy response.

Then visit `https://music.example.com` and sign in with Slack.

## Auto-Deploy (CD)

To automatically redeploy on every push:

1. Go to your service's **Deployments** tab
2. Enable **Auto Deploy**
3. Dokploy will trigger a rebuild on every push to your configured branch

Alternatively, use Dokploy's **webhook URL** in your Git provider's webhook settings for more control.

## Files Overview

| File | Purpose |
|------|---------|
| `docker-compose.dokploy.yml` | Production compose — health check, no port binding (Traefik routes traffic) |
| `docker/nginx-dokploy.conf` | HTTP-only nginx — no SSL directives (Traefik handles TLS) |
| `docker/entrypoint-dokploy.sh` | Simplified entrypoint — no self-signed cert generation |

These are separate from the dev files (`docker-compose.yml`, `docker/nginx.conf`, `docker/entrypoint.sh`) which remain unchanged for local development.

## Updating

Push to your branch. If auto-deploy is enabled, Dokploy rebuilds automatically. Otherwise, click **Deploy** in the dashboard.

## Troubleshooting

**Container keeps restarting:**
Check logs in Dokploy's **Logs** tab. Common causes:
- Missing environment variables (especially `INTERNAL_API_SECRET`, `SESSION_SECRET`)
- Database path not writable — ensure `./data` volume is mounted

**Health check failing:**
The health check hits `http://localhost:3000/health` inside the container. If it fails:
- Check that all three processes started (bun server, web app, nginx)
- Verify port 3000 is not conflicting with another service

**Slack login not working:**
- Verify `SLACK_REDIRECT_URI` and `VITE_SLACK_REDIRECT_URI` match your domain exactly
- Ensure the Slack app's OAuth redirect URL matches too
