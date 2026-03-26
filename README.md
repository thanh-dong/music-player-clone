# SilentiumFM

A team music voting and queue management web app. Members submit YouTube songs, vote on the queue, and top-voted songs play through an embedded player.

## Features

- **Song Queue** — Submit YouTube URLs, vote-sorted playlist resets daily at midnight (UTC+7)
- **Voting** — One vote per song, no self-votes, real-time queue reordering
- **Embedded Player** — YouTube player with auto-advance to next song
- **Gamification** — Points (submit/vote/play), 7 achievement types, streaks, leaderboard (daily/weekly/all-time)
- **Lucky Skip** — One skip per week to remove a song from the queue
- **Flagging** — Users flag inappropriate songs; 5 flags auto-suspends with point clawback
- **Admin Controls** — User management, song/genre blacklists, flagged song review (single + bulk)
- **Slack Integration** — OAuth login, `/add` slash command, now-playing + daily summary notifications
- **YouTube Data API** — Genre detection, duration metadata, embeddability pre-check
- **Real-Time** — Socket.IO broadcasts for queue changes, new songs, now-playing updates
- **History** — Browse past daily playlists by date

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 19, TanStack Start/Router/Query, Tailwind CSS v4 |
| Backend | Hono, Bun runtime, bun:sqlite (WAL mode) |
| Real-time | Socket.IO |
| Auth | Slack OAuth |
| Linting | Biome |
| Package Manager | pnpm workspaces |

## Architecture

```
packages/
  web/       @music-player/web      TanStack Start app (SSR + server functions)   port 3000
  server/    @music-player/server   Hono API server (Bun runtime)                 port 3001
  shared/    @music-player/shared   Shared types and constants
```

The web app proxies all writes to the API server via internal HTTP. The API server is the sole writer to SQLite. Shared package has zero runtime dependencies.

## Getting Started

### Prerequisites

- Node.js >= 20
- Bun >= 1.1
- pnpm
- A Slack app (for OAuth login) — see `docs/slack-bot-setup.md`

### Setup

```bash
# Install dependencies
pnpm install

# Configure environment
cp .env.example .env
# Edit .env with your Slack credentials and secrets

# Start development servers
pnpm dev
```

This starts the web app on `http://localhost:3000` and the API server on `http://localhost:3001`.

### Environment Variables

See `.env.example` for all variables. Key ones:

| Variable | Required | Description |
|----------|----------|-------------|
| `INTERNAL_API_SECRET` | Yes | Shared secret for web-to-server communication |
| `SLACK_CLIENT_ID` | Yes | Slack OAuth app client ID |
| `SLACK_CLIENT_SECRET` | Yes | Slack OAuth app client secret |
| `ADMIN_SLACK_ID` | Yes | Slack user ID of the super admin |
| `YOUTUBE_API_KEY` | No | Enables genre detection + embeddability check |
| `SLACK_BOT_TOKEN` | No | Enables Slack bot notifications |

## Commands

```bash
pnpm dev                                  # Start both servers
pnpm --filter @music-player/web dev       # Web only
pnpm --filter @music-player/server dev    # API only
pnpm -r typecheck                         # Type-check all packages
pnpm -r lint                              # Lint all packages
pnpm lint:fix                             # Auto-fix lint issues
pnpm --filter @music-player/web build     # Production build (web)
pnpm --filter @music-player/server build  # Production build (server)
```

## Docker (Single Container, Option A)

This repository includes a single-container Docker setup where Nginx fronts both services on one origin.

Local mode uses `Dockerfile` + `docker-compose.yml`.
LAN mode uses `Dockerfile.lan` + `docker-compose.lan.yml`.

- Public port: `3000`
- Internal web SSR: `3100`
- Internal API server: `3001`
- Proxied paths: `/socket.io`, `/audio`, `/slack`, `/health`
- Blocked externally: `/internal/*`

### Localhost

```bash
task docker:local
```

### LAN (example IP)

```bash
task docker:lan -- 10.10.0.162
```

Use `.local.env` or `.lan.env` and update values before running.

You can also use:

```bash
task run -- local
task run -- lan
task local
task lan -- 10.10.0.162
```

Direct compose commands:

```bash
docker compose --env-file .local.env up --build
docker compose -f docker-compose.lan.yml --env-file .lan.env up --build
```

## Documentation

- [Architecture](docs/architecture.md) — File tree, routes, types, patterns
- [Code Standards](docs/code-standards/standards.md) — 20 rules with examples
- [Slack Bot Setup](docs/slack-bot-setup.md) — Slack app configuration
- [YouTube API Setup](docs/youtube-api-setup.md) — Google Cloud setup for YouTube Data API

## License

Private project.
