## Source of Truth

**Before modifying ANY file, read the relevant context from `.truth/`:**

1. Check `.truth/architecture/code-map.yaml` — find which component owns the file
2. Read the component YAML in `.truth/architecture/components/` — understand goal, dependencies, refs, rules
3. Read applicable refs in `.truth/architecture/refs/` — follow the patterns (golden examples)
4. Read applicable rules in `.truth/architecture/rules/` — follow the standards
5. If UI-related, read `.truth/behavior/apps/silentiumfm.sft.yaml` — check screen specs, events, states
6. Check `.truth/knowledge/glossary.yaml` for domain terminology
7. Check `.truth/knowledge/constraints.yaml` for technical/business limits

**When making changes:**
- New file? Update `.truth/architecture/code-map.yaml` to assign it to a component.
- Architecture change? Create ADR in `.truth/architecture/adrs/`.
- New screen or flow? Update `.truth/behavior/`.
- New cross-cutting pattern? Create ref in `.truth/architecture/refs/`.
- New standard? Create rule in `.truth/architecture/rules/`.

Master index: `.truth/index.yaml`

## Project

Music Player (SilentiumFM) is a team music voting and queue management web app. Members submit YouTube songs, vote on the queue, and top-voted songs play via server-side audio streaming (yt-dlp + FFmpeg → Ogg Opus). Includes gamification (points, achievements, streaks, leaderboard), admin broadcast controls, demo mode with guided tours, Slack integration, and real-time updates.

Current status: feature-complete through Phase 5. Core MVP, gamification, Slack bot, polish, audio streaming, and demo mode all implemented.

## Monorepo Layout

pnpm workspaces with three scoped packages:

```
packages/
  web/       @music-player/web      TanStack Start app (SSR, server functions, UI)  port 3000
  server/    @music-player/server   API server (Hono + Bun)                          port 3001
  shared/    @music-player/shared   Types and constants (imported by both)
```

`@music-player/web` serves the client and thin server functions that proxy writes to `@music-player/server`. `@music-player/server` is the sole writer to the database. `@music-player/shared` is a pure TypeScript package with no runtime dependencies.

## Commands

```bash
pnpm install                              Install all workspace dependencies
pnpm dev                                  Start both servers in parallel
pnpm --filter @music-player/web dev       Start web dev server (port 3000)
pnpm --filter @music-player/server dev    Start API server via bun --watch (port 3001)
pnpm --filter @music-player/web build     Build the web app for production
pnpm --filter @music-player/server build  Build the server via bun build
pnpm -r typecheck                         Type-check all packages
pnpm -r lint                              Lint all packages (biome check)
pnpm lint:fix                             Auto-fix lint issues (biome check --write)
pnpm test                                 Run all tests across packages
pnpm test:server                          Run server tests (bun:test)
pnpm test:web                             Run web tests (vitest)
pnpm test:shared                          Run shared tests (vitest)
```

## Testing

- `@music-player/server`: `bun:test` (native Bun test runner). Tests in `src/**/*.test.ts`. **IMPORTANT:** Always run server tests via `pnpm test:server` (never `bun test` directly). The test script (`scripts/run-tests.sh`) isolates each test file with its own temp SQLite database. Running `bun test` directly will be blocked by the preload guard (`bunfig.toml` + `src/test-guard.ts`) to prevent test data from polluting the dev database.
- `@music-player/web`: Vitest + @testing-library/react + jsdom. Tests in `src/**/*.test.{ts,tsx}`.
- `@music-player/shared`: Vitest. Tests in `src/**/*.test.ts`.

## Browser Testing

When using Playwright MCP or Chrome DevTools MCP:

- Always use `https://127.0.0.1:3000` as the base URL. NEVER use `localhost` or `http://`. Slack OAuth redirect is configured for `127.0.0.1`, so using `localhost` will break authentication flows.
- Save all artifacts (screenshots, downloads, etc.) to `.playwright-mcp/` directory at the project root. This directory is gitignored.
- The dev server uses HTTPS with a self-signed cert. Both Playwright MCP and Chrome DevTools MCP require a CDP workaround before navigating. Use `browser_run_code` to set it up first, then regular tools (`browser_navigate`, `browser_click`, etc.) work for the rest of the session:

```js
async (page) => {
  const client = await page.context().newCDPSession(page);
  await client.send('Security.setIgnoreCertificateErrors', { ignore: true });
  await page.goto('https://127.0.0.1:3000', { waitUntil: 'networkidle' });
}
```

- Do NOT create a new browser context (`browser.newContext()`) — it opens a second browser window.

## Linting

Biome (not ESLint/Prettier). Config in `biome.json`. Run `pnpm lint` to check, `pnpm lint:fix` to auto-fix.

## Environment Variables

All variables go in `.env` at the monorepo root. Both servers read from it. `@music-player/server` uses Bun's `--env-file=../../.env` flag. See `.env.example` for template.

Required: `INTERNAL_API_SECRET`, `SERVER_INTERNAL_URL`, `DATABASE_PATH`, Slack OAuth vars (`SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `SLACK_REDIRECT_URI`, `ADMIN_SLACK_ID`), client-side Slack vars (`VITE_SLACK_CLIENT_ID`, `VITE_SLACK_REDIRECT_URI`). Optional: `YOUTUBE_API_KEY` (enables genre detection + embeddability check), Slack bot vars (`SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`, `SLACK_MUSIC_CHANNEL_ID`), audio streaming vars (`VITE_SERVER_URL`, `YT_DLP_PATH`, `FFMPEG_PATH`, `AUDIO_STREAM_BITRATE`).

## Tech Stack

- `@music-player/web`: @tanstack/react-start, @tanstack/react-router, @tanstack/react-query, react 19, tailwindcss v4, socket.io-client, framer-motion, driver.js, ogg-opus-decoder, lucide-react, date-fns, zod
- `@music-player/server`: hono, socket.io, @socket.io/bun-engine, date-fns, zod, bun:sqlite. Runs on Bun runtime.
- `@music-player/shared`: typescript only, no runtime dependencies
- Node >= 20 for web, Bun >= 1.1 for server. ESM throughout.

## Database

SQLite via `bun:sqlite` with WAL mode. 7 schema migration versions run on startup. 13 tables: `users`, `sessions`, `songs`, `votes`, `flags`, `blacklisted_songs`, `blocked_genres`, `history`, `skips`, `achievements`, `point_events`, `app_state`, `_migrations`. Notable columns added in later migrations: `songs.duration_seconds` (V5), `sessions.is_demo` (V6, for demo mode), `songs.played` (V7, replay queue ordering). Song status values: `active`, `suspended`, `blacklisted`, `removed`. The `played` column is a separate boolean flag, not a status.

## Real-Time

Socket.IO for server-to-client broadcasts. Queue events: `queue:updated`, `song:added`, `song:removed`, `nowplaying:changed`, `leaderboard:updated`, `queue:reset`. Audio events: `audio:ready`, `audio:paused`, `audio:seeked`, `audio:finished`, `audio:error`. Admin events: `flagged:updated`, `blacklist:updated`, `users:updated`. Demo mode uses Socket.IO rooms (`io.to("demo")`) for isolated events. TanStack Query polling as fallback (60s staleTime, `refetchOnWindowFocus: false`).

## Hexagonal Architecture (Domain Isolation)

The server uses hexagonal architecture. Each domain (music, game, etc.) is a self-contained module under `packages/server/src/domains/`. Domains communicate **only** through `/internal/*` HTTP routes — never by importing each other's code or querying each other's tables.

### Domain Structure

```
packages/server/src/domains/
  music/          ← owns: songs, votes, queue, streaming, gamification
    routes/internal/
    lib/
    db/
    types.ts
    index.ts      ← exports Hono sub-app, mounted at /internal/music/*
  game/           ← owns: matches, game scores, game state
    routes/internal/
    lib/
    db/
    types.ts
    index.ts      ← exports Hono sub-app, mounted at /internal/game/*
```

### Strict Rules

- **NEVER import from another domain's directory.** `domains/game/` must not import from `domains/music/lib/` or vice versa.
- **NEVER query another domain's database tables.** If game needs song data, call `GET /internal/music/songs/:id`, don't `SELECT FROM songs`.
- **NEVER add columns to another domain's tables.** Create your own table instead (e.g., game creates `game_songs`, not adding game columns to `songs`).
- **Cross-domain reads/writes go through internal HTTP routes only.** The providing domain owns the route, the consuming domain calls it.
- **Each domain manages its own migrations.** Never modify another domain's `db/schema.ts`.
- **Domain-specific types stay in the domain.** Only types used by multiple domains go in `@music-player/shared`.

### When to Create a New Internal Route

Create a new route when a domain needs to read data, trigger an action, or validate state in another domain. The **owning** domain creates and maintains the route.

```typescript
// WRONG — game queries music's table directly
import { db } from "../../domains/music/lib/db.js";
db.prepare("SELECT * FROM songs WHERE id = ?1").get(songId);

// RIGHT — game calls music's API
const res = await fetch(`${SERVER_URL}/internal/music/songs/${songId}`, {
  headers: { "x-internal-secret": INTERNAL_API_SECRET },
});
```

### Shared Infrastructure

Top-level server utilities (middleware, validate, broadcast, db connection) are shared infrastructure — any domain can import them. `@music-player/shared` is the cross-cutting types/constants layer. Neither contains domain logic.

For full guidelines, decision trees, and anti-patterns: invoke the `hexagonal-architecture` skill.

## Constraints

- Never expose `/internal/*` routes externally. They are localhost-only between the two servers.
- Never edit `routeTree.gen.ts`. It is auto-generated by TanStack Router.
- All writes from web must proxy through `forwardToServer()` to the API server.
- Parameterized prepared statements for all SQL queries -- never interpolate.

## Specs

This project uses `.specs/` for requirement tracking.
For spec questions, changes, verification → `/spec`.
Operations: onboard, add, query, verify, map, confirm, audit.

## Reference

Detailed architecture docs (file tree, routes, types, patterns): `docs/architecture.md`

Code standards (20 rules with examples): `docs/code-standards/standards.md`

Validation checklist: `docs/code-standards/validation-checklist.md`

Task index and development phases: `.claude/tasks/00-overview.md`

Additional guides: `docs/onboarding.md`, `docs/slack-bot-setup.md`, `docs/youtube-api-setup.md`

GitHub issue templates: `.github/ISSUE_TEMPLATE/` (bug_report.md, feature_request.md)
