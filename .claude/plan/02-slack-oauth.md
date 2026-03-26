# Slack OAuth Login + Session — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Implement Slack OAuth sign-in so any Silentium employee can authenticate, create a session cookie on success, and protect all app routes behind auth middleware.

**Architecture:** The server (Hono/Bun) handles the full OAuth flow via public routes (`/auth/slack`, `/auth/callback`, `/auth/logout`). It exchanges codes with Slack, upserts users, and creates sessions. The web app (TanStack Start) has a public `/login` page and an auth middleware layer that validates sessions via an internal API call to the server. All protected routes redirect to `/login` if unauthenticated.

**Tech Stack:** Hono (server routes), bun:sqlite (sessions/users), TanStack Start server functions, TanStack Router (file-based routing), Tailwind CSS v4, Zod (validation)

---

## Task 1: Add Environment Variables

**Files:**
- Modify: `/.env.example`
- Modify: `/.env` (local dev only, git-ignored)
- Modify: `packages/server/src/lib/config.ts`

**Step 1: Update `.env.example` with new Slack OAuth variables**

```
# --- Existing ---
INTERNAL_API_SECRET=change-me-to-a-random-secret
SERVER_INTERNAL_URL=http://localhost:3001
VITE_SERVER_URL=http://localhost:3001

# --- Slack OAuth ---
SLACK_CLIENT_ID=
SLACK_CLIENT_SECRET=
SLACK_REDIRECT_URI=http://localhost:3000/auth/callback
SESSION_SECRET=
ADMIN_SLACK_ID=
```

**Step 2: Update `.env` with placeholder dev values**

Add the same keys with empty values (user fills in real Slack app credentials).

**Step 3: Export new config values from `packages/server/src/lib/config.ts`**

Add after the existing exports:

```typescript
export const SLACK_CLIENT_ID = requireEnv("SLACK_CLIENT_ID");
export const SLACK_CLIENT_SECRET = requireEnv("SLACK_CLIENT_SECRET");
export const SLACK_REDIRECT_URI = requireEnv("SLACK_REDIRECT_URI");
export const SESSION_SECRET = requireEnv("SESSION_SECRET");
export const ADMIN_SLACK_ID = process.env.ADMIN_SLACK_ID ?? "";
```

Note: `ADMIN_SLACK_ID` is optional (defaults to empty string — no auto-admin).

---

## Task 2: Add Shared Auth Types

**Files:**
- Modify: `packages/shared/src/types.ts`
- Modify: `packages/shared/src/index.ts` (only if new file created — re-export)

**Step 1: Add auth-related types to `packages/shared/src/types.ts`**

Append after existing types:

```typescript
export interface User {
  slack_id: string;
  display_name: string;
  avatar_url: string | null;
  email: string | null;
  is_admin: boolean;
  points: number;
  streak_days: number;
  last_active_date: string | null;
  created_at: string;
}

export interface Session {
  id: string;
  user_id: string;
  expires_at: string;
  created_at: string;
}

export interface AuthUser {
  slack_id: string;
  display_name: string;
  avatar_url: string | null;
  email: string | null;
  is_admin: boolean;
}
```

`AuthUser` is the subset returned to the web app for display/context. `User` is the full DB row shape. They're already re-exported by `packages/shared/src/index.ts` since it does `export * from "./types.js"`.

**Step 2: Verify the re-export in `packages/shared/src/index.ts`**

The file already has:
```typescript
export * from "./types.js";
export * from "./constants.js";
```

No change needed — new types are auto-exported.

---

## Task 3: Server Auth Routes — OAuth Flow (Public Routes)

**Files:**
- Create: `packages/server/src/routes/auth.ts`
- Modify: `packages/server/src/index.ts` (mount the new routes)

These are **public** routes (no `X-Internal-Secret` check) — the browser hits them directly.

**Step 1: Create `packages/server/src/routes/auth.ts`**

```typescript
import { Hono } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import db from "../lib/db.js";
import {
  SLACK_CLIENT_ID,
  SLACK_CLIENT_SECRET,
  SLACK_REDIRECT_URI,
  SESSION_SECRET,
  ADMIN_SLACK_ID,
} from "../lib/config.js";

const app = new Hono();

// ─── GET /auth/slack ─────────────────────────────────────────────
// Redirects the browser to Slack's OAuth authorize page.
app.get("/slack", (c) => {
  const state = crypto.randomUUID();

  setCookie(c, "oauth_state", state, {
    httpOnly: true,
    secure: false,       // false for localhost dev; true in production
    sameSite: "Lax",
    maxAge: 300,         // 5 minutes
    path: "/",
  });

  const params = new URLSearchParams({
    client_id: SLACK_CLIENT_ID,
    user_scope: "identity.basic,identity.email,identity.avatar",
    redirect_uri: SLACK_REDIRECT_URI,
    state,
  });

  return c.redirect(`https://slack.com/oauth/v2/authorize?${params.toString()}`);
});

// ─── GET /auth/callback ──────────────────────────────────────────
// Slack redirects here after the user authorizes.
app.get("/callback", async (c) => {
  const { code, state } = c.req.query();
  const storedState = getCookie(c, "oauth_state");

  // CSRF check
  if (!state || !storedState || state !== storedState) {
    return c.text("Invalid OAuth state", 403);
  }
  deleteCookie(c, "oauth_state", { path: "/" });

  if (!code) {
    return c.text("Missing authorization code", 400);
  }

  // Exchange code for access token
  const tokenRes = await fetch("https://slack.com/api/oauth.v2.accessToken", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: SLACK_CLIENT_ID,
      client_secret: SLACK_CLIENT_SECRET,
      code,
      redirect_uri: SLACK_REDIRECT_URI,
    }),
  });

  const tokenData = (await tokenRes.json()) as {
    ok: boolean;
    authed_user?: { id: string; access_token: string };
    error?: string;
  };

  if (!tokenData.ok || !tokenData.authed_user) {
    return c.text(`Slack OAuth error: ${tokenData.error ?? "unknown"}`, 400);
  }

  const userToken = tokenData.authed_user.access_token;

  // Fetch user identity
  const identityRes = await fetch("https://slack.com/api/users.identity", {
    headers: { Authorization: `Bearer ${userToken}` },
  });

  const identityData = (await identityRes.json()) as {
    ok: boolean;
    user?: { id: string; name: string; email: string; image_192?: string };
    error?: string;
  };

  if (!identityData.ok || !identityData.user) {
    return c.text(`Slack identity error: ${identityData.error ?? "unknown"}`, 400);
  }

  const slackUser = identityData.user;
  const isAdmin = ADMIN_SLACK_ID !== "" && slackUser.id === ADMIN_SLACK_ID ? 1 : 0;

  // Upsert user
  db.prepare(
    `INSERT INTO users (slack_id, display_name, avatar_url, email, is_admin)
     VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT(slack_id) DO UPDATE SET
       display_name = excluded.display_name,
       avatar_url   = excluded.avatar_url,
       email        = excluded.email,
       is_admin     = CASE WHEN excluded.is_admin = 1 THEN 1 ELSE users.is_admin END`,
  ).run(slackUser.id, slackUser.name, slackUser.image_192 ?? null, slackUser.email, isAdmin);

  // Create session (8 hour expiry)
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();

  db.prepare(
    `INSERT INTO sessions (id, user_id, expires_at) VALUES (?1, ?2, ?3)`,
  ).run(sessionId, slackUser.id, expiresAt);

  // Set session cookie
  setCookie(c, "session_id", sessionId, {
    httpOnly: true,
    secure: false,       // false for localhost dev; true in production
    sameSite: "Lax",
    maxAge: 28800,       // 8 hours in seconds
    path: "/",
  });

  return c.redirect("http://localhost:3000/");
});

// ─── POST /auth/logout ───────────────────────────────────────────
app.post("/logout", async (c) => {
  const sessionId = getCookie(c, "session_id");

  if (sessionId) {
    db.prepare("DELETE FROM sessions WHERE id = ?").run(sessionId);
    deleteCookie(c, "session_id", { path: "/" });
  }

  return c.redirect("http://localhost:3000/login");
});

export { app as authRoutes };
```

**Key decisions:**
- Uses `user_scope` (not `scope`) per Slack OAuth v2 for Sign in with Slack.
- CSRF state stored in a short-lived cookie (5 min).
- `is_admin` only gets set to 1, never downgraded back to 0 on re-login (the `CASE WHEN` in the upsert).
- `crypto.randomUUID()` is available natively in Bun.

**Step 2: Mount auth routes in `packages/server/src/index.ts`**

Add import and route registration:

```typescript
import { Hono } from "hono";
import { PORT } from "./lib/config.js";
import { authRoutes } from "./routes/auth.js";
import { internalRoutes } from "./routes/internal.js";
import "./lib/db.js";

const app = new Hono();

app.route("/auth", authRoutes);
app.route("/internal", internalRoutes);

app.get("/health", (c) => c.json({ status: "ok" }));

console.log(`@music-player/server listening on port ${PORT}`);

export default {
  port: PORT,
  fetch: app.fetch,
};
```

The only change is adding `import { authRoutes }` and `app.route("/auth", authRoutes)` **before** the internal routes.

---

## Task 4: Internal Auth Validation Route

**Files:**
- Modify: `packages/server/src/routes/internal.ts`

**Step 1: Add `POST /internal/auth/me` route**

Add to `packages/server/src/routes/internal.ts` after the existing middleware and `validate` helper:

```typescript
import db from "../lib/db.js";

const authMeSchema = z.object({
  session_id: z.string().uuid(),
});

app.post("/auth/me", async (c) => {
  const [data, error] = await validate(authMeSchema, c);
  if (error) return error;

  const now = new Date().toISOString();

  const row = db
    .prepare(
      `SELECT u.slack_id, u.display_name, u.avatar_url, u.email, u.is_admin, s.expires_at
       FROM sessions s
       JOIN users u ON u.slack_id = s.user_id
       WHERE s.id = ?1 AND s.expires_at > ?2`,
    )
    .get(data.session_id, now) as
    | { slack_id: string; display_name: string; avatar_url: string | null; email: string | null; is_admin: number; expires_at: string }
    | null;

  if (!row) {
    return c.json({ message: "Unauthorized" }, 401);
  }

  // Session renewal: if expires in < 1 hour, extend by 8 hours
  const expiresAt = new Date(row.expires_at);
  const oneHourFromNow = new Date(Date.now() + 60 * 60 * 1000);

  if (expiresAt < oneHourFromNow) {
    const newExpiry = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
    db.prepare("UPDATE sessions SET expires_at = ?1 WHERE id = ?2").run(newExpiry, data.session_id);
  }

  return c.json({
    slack_id: row.slack_id,
    display_name: row.display_name,
    avatar_url: row.avatar_url,
    email: row.email,
    is_admin: row.is_admin === 1,
  });
});
```

This route:
- Validates the session_id via Zod
- Joins sessions + users to fetch the user
- Returns 401 if session not found or expired
- Auto-renews sessions expiring within 1 hour
- Returns an `AuthUser`-shaped response (with `is_admin` as boolean)

---

## Task 5: Web Auth Library — Server Function + Middleware

**Files:**
- Create: `packages/web/src/lib/auth.ts`

**Step 1: Create `packages/web/src/lib/auth.ts`**

```typescript
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { forwardToServer } from "./internal-api";
import type { AuthUser } from "@music-player/shared";

export const getAuthUser = createServerFn().handler(async () => {
  const sessionId = getCookie("session_id");

  if (!sessionId) {
    return null;
  }

  try {
    const user = await forwardToServer<AuthUser>("/auth/me", {
      session_id: sessionId,
    });
    return user;
  } catch {
    return null;
  }
});
```

**Key notes:**
- `getCookie` from `@tanstack/react-start/server` reads the incoming request cookie on the SSR server.
- This is a **server function** — it runs on the server during SSR and when called from the client.
- Returns `AuthUser | null`. Null means unauthenticated.
- The `forwardToServer` helper adds the `X-Internal-Secret` header automatically.

---

## Task 6: Root Layout — Auth Gate + Redirect

**Files:**
- Modify: `packages/web/src/routes/__root.tsx`

**Step 1: Add `beforeLoad` auth check to root route**

Replace the full content of `packages/web/src/routes/__root.tsx`:

```typescript
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  HeadContent,
  Outlet,
  Scripts,
  useRouter,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { getAuthUser } from "~/lib/auth";
import { createQueryClient } from "~/lib/query-client";
import type { AuthUser } from "@music-player/shared";
import appCss from "~/styles/app.css?url";

const queryClient = createQueryClient();

export interface RouterContext {
  user: AuthUser | null;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  beforeLoad: async () => {
    const user = await getAuthUser();
    return { user };
  },
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Music Player" },
    ],
    links: [{ rel: "stylesheet", href: appCss }],
  }),
  component: RootComponent,
});

function RootComponent() {
  return (
    <QueryClientProvider client={queryClient}>
      <RootDocument>
        <Outlet />
      </RootDocument>
    </QueryClientProvider>
  );
}

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body className="antialiased">
        {children}
        <Scripts />
      </body>
    </html>
  );
}
```

**Key changes from original:**
- `createRootRoute` → `createRootRouteWithContext<RouterContext>()`
- Added `beforeLoad` that calls `getAuthUser()` server function
- The `user` is now available in route context for all child routes via `routeContext.user`
- No redirect here — individual routes decide whether auth is required

**Step 2: Update router to pass initial context**

Modify `packages/web/src/router.tsx`:

```typescript
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import type { RouterContext } from "./routes/__root";

export function getRouter() {
  const router = createRouter({
    routeTree,
    scrollRestoration: true,
    context: {
      user: null,
    } satisfies RouterContext,
  });

  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
```

The `context` property provides default values. `beforeLoad` in root overwrites with real data.

---

## Task 7: Login Page

**Files:**
- Create: `packages/web/src/routes/login.tsx`

**Step 1: Create `packages/web/src/routes/login.tsx`**

```typescript
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/login")({
  beforeLoad: ({ context }) => {
    // If already authenticated, redirect to home
    if (context.user) {
      throw redirect({ to: "/" });
    }
  },
  component: LoginPage,
});

function LoginPage() {
  return (
    <div className="flex items-center justify-center min-h-screen bg-gray-100">
      <div className="bg-white rounded-lg shadow-md p-8 max-w-sm w-full text-center">
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Music Player</h1>
        <p className="text-gray-600 mb-6">Sign in to continue</p>
        <a
          href="http://localhost:3001/auth/slack"
          className="inline-flex items-center justify-center gap-2 w-full px-4 py-3 bg-[#4A154B] text-white font-medium rounded-md hover:bg-[#3a1139] transition-colors"
        >
          <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
            <path d="M5.042 15.165a2.528 2.528 0 0 1-2.52 2.523A2.528 2.528 0 0 1 0 15.165a2.527 2.527 0 0 1 2.522-2.52h2.52v2.52zm1.271 0a2.527 2.527 0 0 1 2.521-2.52 2.527 2.527 0 0 1 2.521 2.52v6.313A2.528 2.528 0 0 1 8.834 24a2.528 2.528 0 0 1-2.521-2.522v-6.313zM8.834 5.042a2.528 2.528 0 0 1-2.521-2.52A2.528 2.528 0 0 1 8.834 0a2.528 2.528 0 0 1 2.521 2.522v2.52H8.834zm0 1.271a2.528 2.528 0 0 1 2.521 2.521 2.528 2.528 0 0 1-2.521 2.521H2.522A2.528 2.528 0 0 1 0 8.834a2.528 2.528 0 0 1 2.522-2.521h6.312zM18.956 8.834a2.528 2.528 0 0 1 2.522-2.521A2.528 2.528 0 0 1 24 8.834a2.528 2.528 0 0 1-2.522 2.521h-2.522V8.834zm-1.27 0a2.528 2.528 0 0 1-2.523 2.521 2.527 2.527 0 0 1-2.52-2.521V2.522A2.527 2.527 0 0 1 15.163 0a2.528 2.528 0 0 1 2.523 2.522v6.312zM15.163 18.956a2.528 2.528 0 0 1 2.523 2.522A2.528 2.528 0 0 1 15.163 24a2.527 2.527 0 0 1-2.52-2.522v-2.522h2.52zm0-1.27a2.527 2.527 0 0 1-2.52-2.523 2.527 2.527 0 0 1 2.52-2.52h6.315A2.528 2.528 0 0 1 24 15.163a2.528 2.528 0 0 1-2.522 2.523h-6.315z" />
          </svg>
          Sign in with Slack
        </a>
      </div>
    </div>
  );
}
```

**Key decisions:**
- If user is already logged in and visits `/login`, redirect to `/`.
- Links directly to `http://localhost:3001/auth/slack` (the server's public OAuth route).
- Slack brand purple (`#4A154B`) for the button.
- Inline SVG Slack logo icon.

---

## Task 8: Protect Home Route (and Pattern for All Future Routes)

**Files:**
- Modify: `packages/web/src/routes/index.tsx`

**Step 1: Add auth guard to the index route**

```typescript
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  beforeLoad: ({ context }) => {
    if (!context.user) {
      throw redirect({ to: "/login" });
    }
  },
  component: IndexPage,
});

function IndexPage() {
  const { user } = Route.useRouteContext();

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-gray-100">
      <div className="bg-white rounded-lg shadow-md p-8 max-w-md w-full text-center">
        <div className="mb-4">
          {user.avatar_url && (
            <img
              src={user.avatar_url}
              alt={user.display_name}
              className="w-16 h-16 rounded-full mx-auto mb-2"
            />
          )}
          <h1 className="text-xl font-bold text-gray-900">
            Welcome, {user.display_name}
          </h1>
          {user.is_admin && (
            <span className="inline-block mt-1 px-2 py-0.5 text-xs font-medium bg-purple-100 text-purple-800 rounded-full">
              Admin
            </span>
          )}
        </div>
        <p className="text-gray-600 mb-6">Music Player</p>
        <form method="post" action="http://localhost:3001/auth/logout">
          <button
            type="submit"
            className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900 underline"
          >
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}
```

**Key points:**
- `beforeLoad` checks `context.user` — if null, redirects to `/login`.
- `Route.useRouteContext()` gives typed access to `user` (which is non-null here because of the guard).
- Shows avatar, display name, admin badge.
- Logout form POSTs to the server's `/auth/logout`.

---

## Task 9: CORS Configuration for Cross-Origin Cookies

**Files:**
- Modify: `packages/server/src/index.ts`

The web app runs on `localhost:3000` and the server on `localhost:3001`. The OAuth flow redirects the browser to the server and back, and cookies need to work cross-origin. We also need CORS for the logout POST.

**Step 1: Add CORS middleware to the server**

Update `packages/server/src/index.ts`:

```typescript
import { Hono } from "hono";
import { cors } from "hono/cors";
import { PORT } from "./lib/config.js";
import { authRoutes } from "./routes/auth.js";
import { internalRoutes } from "./routes/internal.js";
import "./lib/db.js";

const app = new Hono();

app.use(
  "/auth/*",
  cors({
    origin: "http://localhost:3000",
    credentials: true,
  }),
);

app.route("/auth", authRoutes);
app.route("/internal", internalRoutes);

app.get("/health", (c) => c.json({ status: "ok" }));

console.log(`@music-player/server listening on port ${PORT}`);

export default {
  port: PORT,
  fetch: app.fetch,
};
```

CORS is only needed on `/auth/*` routes (the public-facing ones). Internal routes are server-to-server and don't need CORS.

---

## Task 10: Typecheck and Lint

**Step 1: Run typecheck across all packages**

Run: `pnpm -r typecheck`

Expected: All packages pass with 0 errors.

**Step 2: Run lint**

Run: `pnpm -r lint`

Expected: No errors. Warnings for unused variables are acceptable but should be minimal.

**Step 3: Fix any issues**

If typecheck or lint fails, fix the specific issues. Common problems:
- Missing `.js` extension on imports in server package
- Unused imports flagged by Biome
- Type mismatches between SQLite row shapes and TypeScript interfaces

---

## Summary of All Files Changed

| Action | File |
|--------|------|
| Modify | `.env.example` |
| Modify | `.env` |
| Modify | `packages/server/src/lib/config.ts` |
| Modify | `packages/shared/src/types.ts` |
| Create | `packages/server/src/routes/auth.ts` |
| Modify | `packages/server/src/index.ts` |
| Modify | `packages/server/src/routes/internal.ts` |
| Create | `packages/web/src/lib/auth.ts` |
| Modify | `packages/web/src/routes/__root.tsx` |
| Modify | `packages/web/src/router.tsx` |
| Create | `packages/web/src/routes/login.tsx` |
| Modify | `packages/web/src/routes/index.tsx` |

---

## Acceptance Criteria Mapping

| Criteria | Covered in |
|----------|-----------|
| Unauthenticated visit to `/` redirects to `/login` | Task 8 — `beforeLoad` guard |
| "Sign in with Slack" initiates OAuth flow | Task 7 — login page links to `/auth/slack` |
| After OAuth, user is created/updated in DB and redirected to `/` | Task 3 — callback route upserts + redirects |
| `ADMIN_SLACK_ID` user gets `is_admin = 1` on login | Task 3 — upsert CASE logic |
| Logout clears session and redirects to `/login` | Task 3 — `POST /auth/logout` |
| Session cookie is httpOnly and expires after 8h | Task 3 — `setCookie` options |
| `pnpm -r typecheck` passes | Task 10 |
