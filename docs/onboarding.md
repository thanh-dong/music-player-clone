# Developer Onboarding Guide

Welcome to SilentiumFM — a team music voting and queue management app. This guide will get you up and running, then teach you how the codebase works and how to contribute.

---

## 1. Quick Start

### Prerequisites

| Tool | Version | Why |
|------|---------|-----|
| Node.js | >= 20 | Runs the web dev server |
| Bun | >= 1.1 | Runs the API server + SQLite |
| pnpm | latest | Monorepo package manager |

### First-Time Setup

```bash
# Clone and enter the project
git clone <repo-url>
cd music-player

# Install all workspace dependencies
pnpm install

# Create your environment file
cp .env.example .env
```

Edit `.env` with real values. At minimum you need:

| Variable | Where to get it |
|----------|----------------|
| `INTERNAL_API_SECRET` | Generate any random string |
| `SLACK_CLIENT_ID` | Slack app settings → OAuth |
| `SLACK_CLIENT_SECRET` | Slack app settings → OAuth |
| `SLACK_REDIRECT_URI` | `http://localhost:3000/auth/callback` |
| `ADMIN_SLACK_ID` | Your Slack user ID (starts with `U`) |

Optional but recommended: `YOUTUBE_API_KEY` (enables genre detection and embeddability checks). See `docs/youtube-api-setup.md`.

For Slack bot features (`/add` command, notifications): `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`, `SLACK_MUSIC_CHANNEL_ID`. See `docs/slack-bot-setup.md`.

### Start Development

```bash
pnpm dev
```

This starts both servers in parallel:
- **Web app**: http://localhost:3000 (TanStack Start + Vite)
- **API server**: http://localhost:3001 (Hono + Bun)

Visit http://localhost:3000, log in with Slack, and you're in.

---

## 2. Project Structure

### Monorepo Layout

```
packages/
  shared/    @music-player/shared    Types + constants (zero deps)
  server/    @music-player/server    Hono API + SQLite + Socket.IO    port 3001
  web/       @music-player/web       TanStack Start + React 19        port 3000
```

**Data flow**: User → Web (React UI) → Server Function → `forwardToServer()` → API Server → SQLite

The web app **never** touches the database directly. All writes go through the API server via internal HTTP.

### Key Directories

```
packages/server/src/
  index.ts              Server entry point (Bun.serve, Hono app, Socket.IO)
  routes/internal.ts    All 38+ API endpoints
  routes/slack.ts       Slack slash command handler
  lib/                  Business logic (points, achievements, broadcasts, etc.)

packages/web/src/
  routes/_app/          Protected pages (dashboard, add, voting, playlist, etc.)
  routes/auth/          Slack OAuth flow
  components/           Shared React components
  lib/                  Server functions + query helpers (one file per domain)

packages/shared/src/
  types.ts              All shared TypeScript types
  constants.ts          All magic numbers as UPPER_SNAKE_CASE constants
```

### File Naming

- **Utilities / services**: `kebab-case.ts` (e.g., `slack-verify.ts`, `now-playing.ts`)
- **React components**: `PascalCase.tsx` (e.g., `Sidebar.tsx`, `FlagModal.tsx`)
- **Route files**: kebab-case, matching URL path (e.g., `routes/_app/leaderboard.tsx` → `/leaderboard`)

---

## 3. Architecture

### How Requests Flow

```
Browser
  ↓ (React event)
Server Function (runs on web server, SSR)
  ↓ (HTTP POST with X-Internal-Secret header)
API Server (Hono route at localhost:3001/internal/*)
  ↓ (parameterized SQL)
SQLite (WAL mode)
  ↓ (optional)
Socket.IO broadcast → all connected clients
```

### Package Boundaries (strict)

| Rule | Detail |
|------|--------|
| `shared` has zero runtime deps | Only types and constants. No imports from `server` or `web`. |
| `web` never writes to DB | All mutations go through `forwardToServer()`. |
| `/internal/*` routes are localhost-only | Never expose them externally. Authenticated via `X-Internal-Secret` header. |

### Database

SQLite via `bun:sqlite` with WAL mode and foreign keys. Schema migrations run automatically on server startup (`lib/db-schema.ts`). Key tables:

- `users` — Slack profiles, admin flag, points, streak
- `songs` — Submissions with status lifecycle: `active` → `played` / `suspended` / `blacklisted`
- `votes` — One vote per user per song
- `flags` — User reports (5 flags = auto-suspend)
- `achievements` — 7 badge types
- `point_events` — Full points ledger

### Real-Time Updates

Socket.IO pushes events from server to all clients:

| Event | When |
|-------|------|
| `queue:updated` | Vote changes, song added/removed |
| `song:added` | New song submitted |
| `nowplaying:changed` | Now-playing song advances |
| `leaderboard:updated` | Rankings change (debounced 500ms) |
| `queue:reset` | Daily midnight reset (UTC+7) |

TanStack Query polling is the fallback (30s playlist, 60s general).

---

## 4. Code Patterns

These are the established patterns. Follow them for consistency.

### Server: Adding an API Endpoint

In `packages/server/src/routes/internal.ts`:

```typescript
// 1. Define schema at module scope
const myFeatureSchema = z.object({
  song_id: z.string(),
  session_id: z.string(),
});

// 2. Create route using validate() helper
app.post("/my-feature/action", async (c) => {
  const [data, err] = await validate(myFeatureSchema, c);
  if (!data) return err;

  const user = await requireAuth(data.session_id);
  if (!user) return c.json({ success: false, error: "Not authenticated" }, 401);

  // Business logic + parameterized SQL
  const stmt = db.prepare("SELECT * FROM songs WHERE id = ?");
  const song = stmt.get(data.song_id);

  return c.json({ success: true, data: song });
});
```

### Web: Server Function + forwardToServer

In `packages/web/src/lib/my-feature.ts`:

```typescript
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

const actionSchema = z.object({
  song_id: z.string(),
});

export const doAction = createServerFn({ method: "POST" })
  .inputValidator(actionSchema)
  .handler(async ({ data }) => {
    return forwardToServer<{ success: boolean }>("/my-feature/action", data);
  });
```

### Web: Using Data in Components

```typescript
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

// Fetching
const { data, isLoading } = useQuery({
  queryKey: ["my-feature"],
  queryFn: () => fetchMyFeature(),
  staleTime: 60_000,
});

// Mutating
const queryClient = useQueryClient();
const mutation = useMutation({
  mutationFn: (input: ActionInput) => doAction({ data: input }),
  onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: ["my-feature"] });
  },
});
```

### React Component Structure

```typescript
interface SongCardProps {
  title: string;
  artist: string;
  variant?: "default" | "compact";
}

const variantStyles: Record<string, string> = {
  default: "p-4 gap-3",
  compact: "p-2 gap-2",
};

export function SongCard({ title, artist, variant = "default" }: SongCardProps): JSX.Element {
  if (!title) return null;

  return (
    <div className={`flex items-center ${variantStyles[variant]}`}>
      <span className="font-medium">{title}</span>
      <span className="text-gray-500">{artist}</span>
    </div>
  );
}
```

### Response Envelope (All API Responses)

```typescript
// Success
return c.json({ success: true, data: result });

// Error — use correct HTTP codes
return c.json({ success: false, error: "Invalid input" }, 400);       // Validation
return c.json({ success: false, error: "Not authenticated" }, 401);   // No session
return c.json({ success: false, error: "Admin required" }, 403);      // Authorization
return c.json({ success: false, error: "Already exists" }, 409);      // Conflict
```

---

## 5. Common Tasks

### Adding a New Page

1. Create `packages/web/src/routes/_app/my-page.tsx`
2. Define the route:
   ```typescript
   import { createFileRoute } from "@tanstack/react-router";

   export const Route = createFileRoute("/_app/my-page")({
     component: MyPage,
   });

   function MyPage() {
     return <div>My new page</div>;
   }
   ```
3. The route tree auto-regenerates (never edit `routeTree.gen.ts`)
4. Add navigation link in `components/Sidebar.tsx` (update `NAV_ITEMS`)

### Adding a Shared Type

1. Add to `packages/shared/src/types.ts`
2. Re-export from `packages/shared/src/index.ts` if not already
3. Import with `import type { MyType } from "@music-player/shared"`

### Adding a Constant

1. Add to `packages/shared/src/constants.ts` with `UPPER_SNAKE_CASE`
2. Import: `import { MY_CONSTANT } from "@music-player/shared"`

### Adding a Database Migration

1. Open `packages/server/src/lib/db-schema.ts`
2. Add a new version entry to the migrations array
3. Migrations run automatically on server startup

---

## 6. TypeScript Rules

These are enforced by Biome and code review:

| Rule | Example |
|------|---------|
| Explicit return types on exports | `export function foo(): string { ... }` |
| `import type` for type-only imports | `import type { Song } from "@music-player/shared"` |
| `.js` extension on relative imports | `import { db } from "./lib/db.js"` |
| No `any` — use `unknown` or specific types | Biome errors on `any` |
| Discriminated unions for state | `{ success: true; data: T } \| { success: false; error: string }` |

---

## 7. Commands Reference

```bash
# Development
pnpm dev                                  # Both servers (recommended)
pnpm --filter @music-player/web dev       # Web only
pnpm --filter @music-player/server dev    # API only

# Quality checks
pnpm -r typecheck                         # Type-check all packages
pnpm -r lint                              # Lint with Biome
pnpm lint:fix                             # Auto-fix lint issues

# Build
pnpm --filter @music-player/web build     # Production web build
pnpm --filter @music-player/server build  # Production server build
```

---

## 8. Gotchas

1. **`.js` extensions are mandatory** on all relative imports. ESM in both Node and Bun requires them. You'll get runtime errors without them.

2. **`routeTree.gen.ts` is auto-generated.** Never edit it. TanStack Router regenerates it when you add/remove route files.

3. **The web server cannot access the database.** If you need to write data, create a server function that calls `forwardToServer()`.

4. **Tailwind v4, not v3.** Some v3 plugins and patterns don't apply. Check the Tailwind v4 docs if something doesn't work.

5. **`ADMIN_SLACK_ID` is the super-admin.** This user is always treated as admin regardless of the database `is_admin` flag.

6. **Socket.IO is proxied in dev.** Vite proxies `/socket.io` to port 3001. Don't try to connect directly to 3001 from the browser in dev.

7. **Daily reset happens at midnight UTC+7.** All "active" songs become "played", history is archived, streaks update.

8. **Biome, not ESLint.** Run `pnpm lint` (not `npx eslint`). Config is in `biome.json`.

9. **Session cookies are HTTP-only.** Auth state comes from the server via `getAuthUser()` server function. No client-side token storage.

10. **Slack bot features are optional.** The app works without `SLACK_BOT_TOKEN`. Bot notifications just won't fire.

---

## 9. Key Files to Read First

Start with these to understand the system:

| File | What you'll learn |
|------|------------------|
| `packages/shared/src/types.ts` | All data types in the system |
| `packages/shared/src/constants.ts` | All configuration values |
| `packages/server/src/index.ts` | How the server starts |
| `packages/server/src/lib/middleware.ts` | How auth works |
| `packages/web/src/lib/internal-api.ts` | The web→server proxy pattern |
| `packages/web/src/routes/_app.tsx` | Protected layout + auth guard |
| `packages/web/src/routes/_app/index.tsx` | Dashboard (largest page, good reference) |
| `docs/code-standards/standards.md` | All 20 code rules with examples |

---

## 10. Documentation Index

| Doc | Path |
|-----|------|
| Architecture | `docs/architecture.md` |
| Code Standards | `docs/code-standards/standards.md` |
| Validation Checklist | `docs/code-standards/validation-checklist.md` |
| Slack Bot Setup | `docs/slack-bot-setup.md` |
| YouTube API Setup | `docs/youtube-api-setup.md` |
| Task Index | `.claude/tasks/00-overview.md` |
