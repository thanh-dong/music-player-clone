# Slack OAuth Cookie Fix Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Fix the post-login redirect loop by moving OAuth state and session cookie handling entirely to the web app (port 3000), eliminating the cross-port cookie mismatch.

**Architecture:** Slack currently redirects to `localhost:3001/auth/callback`, which sets cookies on port 3001 that the web app on port 3000 never sees. The fix: the web app initiates the OAuth flow (setting the state cookie on port 3000), Slack redirects to a new web route `/auth/callback`, and a new internal Hono endpoint handles the code exchange and returns a session ID — which the web app then sets as a cookie on port 3000.

**Tech Stack:** TanStack Start server functions, Hono internal route, `@tanstack/react-start/server` cookie helpers, `hono/cookie`, Zod, bun:sqlite.

---

## Overview of Changes

```
Before:
  /login → GET :3001/auth/slack → Slack → GET :3001/auth/callback → sets cookie on :3001 → redirect :3000/
  Problem: :3000 never sees the cookie

After:
  /login → GET :3000/auth/slack (server fn) → sets oauth_state cookie on :3000 → redirect Slack
  Slack → GET :3000/auth/callback (TanStack route) → server fn validates state cookie,
    calls POST :3001/internal/auth/exchange { code } → returns session_id
    → sets session_id cookie on :3000 → redirect /
```

**Files changed:**
- `packages/server/src/routes/auth.ts` — remove `/slack` and `/callback` routes; keep `/logout` (updated to clear cookie via redirect to web)
- `packages/server/src/routes/internal.ts` — add `POST /auth/exchange` route
- `packages/web/src/lib/auth.ts` — add `initiateSlackOAuth` server fn + `exchangeOAuthCode` server fn
- `packages/web/src/routes/auth/callback.tsx` — new route that handles the redirect from Slack
- `packages/web/src/routes/login.tsx` — update "Sign in with Slack" to point to `/auth/slack` web route
- `.env.example` — update `SLACK_REDIRECT_URI` to point to `:3000/auth/callback`

---

## Task 1: Add `POST /internal/auth/exchange` to Hono

**Files:**
- Modify: `packages/server/src/routes/internal.ts`

This new internal route receives `{ code }`, exchanges it with Slack for a token, fetches user identity, upserts the user in DB, creates a session, and returns `{ session_id }`. This is exactly the logic currently in `GET /auth/callback` on the Hono server, moved to an internal route.

**Step 1: Write the failing test**

Create `packages/server/src/routes/internal.auth-exchange.test.ts`:

```typescript
import { describe, expect, it, mock, beforeEach } from "bun:test";

// Mock fetch before importing the app
const mockFetch = mock(async (url: string | URL | Request, _opts?: RequestInit) => {
  const urlStr = url.toString();
  if (urlStr.includes("oauth.v2.access")) {
    return new Response(
      JSON.stringify({
        ok: true,
        authed_user: { id: "U123", access_token: "xoxp-test" },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }
  if (urlStr.includes("users.identity")) {
    return new Response(
      JSON.stringify({
        ok: true,
        user: {
          id: "U123",
          name: "Test User",
          email: "test@example.com",
          image_192: "https://example.com/avatar.jpg",
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }
  return new Response(JSON.stringify({ ok: false }), { status: 500 });
});

global.fetch = mockFetch as unknown as typeof fetch;

const { default: app } = await import("../index.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

describe("POST /internal/auth/exchange", () => {
  beforeEach(() => {
    mockFetch.mockClear();
  });

  it("exchanges code, upserts user, returns session_id", async () => {
    const res = await app.fetch(
      new Request("http://localhost/internal/auth/exchange", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-internal-secret": SECRET,
        },
        body: JSON.stringify({ code: "valid-code" }),
      }),
    );

    expect(res.status).toBe(200);
    const body = await res.json() as { success: boolean; data: { session_id: string } };
    expect(body.success).toBe(true);
    expect(typeof body.data.session_id).toBe("string");
    expect(body.data.session_id.length).toBeGreaterThan(0);
  });

  it("returns 400 when code is missing", async () => {
    const res = await app.fetch(
      new Request("http://localhost/internal/auth/exchange", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-internal-secret": SECRET,
        },
        body: JSON.stringify({}),
      }),
    );

    expect(res.status).toBe(400);
    const body = await res.json() as { success: boolean };
    expect(body.success).toBe(false);
  });

  it("returns 403 when secret is missing", async () => {
    const res = await app.fetch(
      new Request("http://localhost/internal/auth/exchange", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: "valid-code" }),
      }),
    );

    expect(res.status).toBe(403);
  });
});
```

**Step 2: Run test to verify it fails**

```bash
bun test packages/server/src/routes/internal.auth-exchange.test.ts
```

Expected: FAIL — route does not exist yet (404).

**Step 3: Add the exchange route to `internal.ts`**

Add these imports at the top of `packages/server/src/routes/internal.ts` (after existing imports):

```typescript
import {
  SLACK_CLIENT_ID,
  SLACK_CLIENT_SECRET,
  SLACK_REDIRECT_URI,
} from "../lib/config.js";
```

Add the schema and route before the `export` line:

```typescript
// ── Auth exchange (OAuth code → session) ─────────────────────────────

const authExchangeSchema = z.object({
  code: z.string().min(1, "code is required"),
});

app.post("/auth/exchange", async (c) => {
  const [data, error] = await validate(authExchangeSchema, c);
  if (error) return error;

  const tokenRes = await fetch("https://slack.com/api/oauth.v2.access", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: SLACK_CLIENT_ID,
      client_secret: SLACK_CLIENT_SECRET,
      code: data.code,
      redirect_uri: SLACK_REDIRECT_URI,
    }),
  });

  const tokenData = (await tokenRes.json()) as {
    ok: boolean;
    authed_user?: { id: string; access_token: string };
    error?: string;
  };

  if (!tokenData.ok || !tokenData.authed_user) {
    return c.json(
      { success: false, error: `Slack OAuth error: ${tokenData.error ?? "unknown"}` },
      400,
    );
  }

  const identityRes = await fetch("https://slack.com/api/users.identity", {
    headers: { Authorization: `Bearer ${tokenData.authed_user.access_token}` },
  });

  const identityData = (await identityRes.json()) as {
    ok: boolean;
    user?: { id: string; name: string; email: string; image_192?: string };
    error?: string;
  };

  if (!identityData.ok || !identityData.user) {
    return c.json(
      { success: false, error: `Slack identity error: ${identityData.error ?? "unknown"}` },
      400,
    );
  }

  const slackUser = identityData.user;
  const isAdmin = ADMIN_SLACK_ID !== "" && slackUser.id === ADMIN_SLACK_ID ? 1 : 0;

  db.prepare(
    `INSERT INTO users (slack_id, display_name, avatar_url, email, is_admin)
     VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT(slack_id) DO UPDATE SET
       display_name = excluded.display_name,
       avatar_url   = excluded.avatar_url,
       email        = excluded.email,
       is_admin     = CASE WHEN excluded.is_admin = 1 THEN 1 ELSE users.is_admin END`,
  ).run(slackUser.id, slackUser.name, slackUser.image_192 ?? null, slackUser.email, isAdmin);

  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(new Date().toISOString());

  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS).toISOString();

  db.prepare("INSERT INTO sessions (id, user_id, expires_at) VALUES (?1, ?2, ?3)").run(
    sessionId,
    slackUser.id,
    expiresAt,
  );

  return c.json({ success: true, data: { session_id: sessionId } });
});
```

Note: `SESSION_DURATION_MS` is already imported from `@music-player/shared` at the top of `internal.ts`.

**Step 4: Run test to verify it passes**

```bash
bun test packages/server/src/routes/internal.auth-exchange.test.ts
```

Expected: PASS (all 3 tests).

**Step 5: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors.

**Step 6: Commit**

```bash
git add packages/server/src/routes/internal.ts packages/server/src/routes/internal.auth-exchange.test.ts
git commit -m "feat(server): add POST /internal/auth/exchange route"
```

---

## Task 2: Update web `auth.ts` — add OAuth initiation and exchange server functions

**Files:**
- Modify: `packages/web/src/lib/auth.ts`

The web app needs two new server functions:
1. `initiateSlackOAuth` — generates state, sets `oauth_state` cookie on port 3000, returns Slack authorization URL
2. `exchangeOAuthCode` — validates state, calls `/internal/auth/exchange`, sets `session_id` cookie on port 3000

No test for these (they use framework-coupled cookie APIs and redirect; integration-tested via the route).

**Step 1: Replace `packages/web/src/lib/auth.ts`**

```typescript
import type { AuthUser } from "@music-player/shared";
import {
  OAUTH_STATE_MAX_AGE_SECONDS,
  SESSION_COOKIE_MAX_AGE_SECONDS,
} from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { deleteCookie, getCookie, setCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

export const getAuthUser = createServerFn().handler(async (): Promise<AuthUser | null> => {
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

export const initiateSlackOAuth = createServerFn().handler(async (): Promise<string> => {
  const state = crypto.randomUUID();

  setCookie("oauth_state", state, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge: OAUTH_STATE_MAX_AGE_SECONDS,
    path: "/",
  });

  const clientId = import.meta.env.VITE_SLACK_CLIENT_ID as string;
  const redirectUri = import.meta.env.VITE_SLACK_REDIRECT_URI as string;

  const params = new URLSearchParams({
    client_id: clientId,
    user_scope: "identity.basic,identity.email,identity.avatar",
    redirect_uri: redirectUri,
    state,
  });

  return `https://slack.com/oauth/v2/authorize?${params.toString()}`;
});

const exchangeSchema = z.object({ code: z.string(), state: z.string() });

export const exchangeOAuthCode = createServerFn()
  .inputValidator(exchangeSchema)
  .handler(async ({ data }): Promise<void> => {
    const storedState = getCookie("oauth_state");

    if (!storedState || data.state !== storedState) {
      throw new Error("Invalid OAuth state");
    }

    deleteCookie("oauth_state", { path: "/" });

    const { session_id } = await forwardToServer<{ session_id: string }>("/auth/exchange", {
      code: data.code,
    });

    setCookie("session_id", session_id, {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      maxAge: SESSION_COOKIE_MAX_AGE_SECONDS,
      path: "/",
    });
  });
```

**Step 2: Type-check**

```bash
pnpm -r typecheck
```

Expected: May have errors about missing env vars — resolve in Task 4. Lint errors about unused imports are expected until the route is created.

**Step 3: Commit**

```bash
git add packages/web/src/lib/auth.ts
git commit -m "feat(web): add initiateSlackOAuth and exchangeOAuthCode server functions"
```

---

## Task 3: Add `/auth/callback` and `/auth/slack` web routes

**Files:**
- Create: `packages/web/src/routes/auth/callback.tsx`
- Create: `packages/web/src/routes/auth/slack.tsx`
- Modify: `packages/web/src/routes/login.tsx`

TanStack Router uses file-based routing. Creating `routes/auth/callback.tsx` registers the `/auth/callback` route automatically.

### 3a: Create `/auth/slack` route

This route runs a server-side redirect to Slack. It uses `createFileRoute` with a `beforeLoad` that calls `initiateSlackOAuth` and throws a redirect.

Create `packages/web/src/routes/auth/slack.tsx`:

```typescript
import { createFileRoute, redirect } from "@tanstack/react-router";
import { initiateSlackOAuth } from "../../lib/auth.js";

export const Route = createFileRoute("/auth/slack")({
  beforeLoad: async () => {
    const slackUrl = await initiateSlackOAuth();
    throw redirect({ href: slackUrl, statusCode: 302 });
  },
});
```

### 3b: Create `/auth/callback` route

Create `packages/web/src/routes/auth/callback.tsx`:

```typescript
import { createFileRoute, redirect } from "@tanstack/react-router";
import { exchangeOAuthCode } from "../../lib/auth.js";

export const Route = createFileRoute("/auth/callback")({
  beforeLoad: async ({ location }) => {
    const code = location.search.code as string | undefined;
    const state = location.search.state as string | undefined;

    if (!code || !state) {
      throw redirect({ to: "/login", statusCode: 302 });
    }

    try {
      await exchangeOAuthCode({ data: { code, state } });
    } catch {
      throw redirect({ to: "/login", statusCode: 302 });
    }

    throw redirect({ to: "/", statusCode: 302 });
  },
});
```

### 3c: Update login page to link to `/auth/slack`

In `packages/web/src/routes/login.tsx`, update the `RightPanel` function — remove the `slackAuthUrl` construction and update `SlackButton`:

```typescript
function RightPanel() {
  return (
    <div className="flex flex-1 items-center justify-center bg-surface px-20 py-12">
      <div className="flex w-[360px] flex-col items-center gap-8">
        <WelcomeGroup />
        <SlackButton href="/auth/slack" />
      </div>
    </div>
  );
}
```

**Step 1: Create the route files and update login**

Create `packages/web/src/routes/auth/` directory and the two files above. Update `login.tsx` as shown.

**Step 2: Type-check**

```bash
pnpm -r typecheck
```

Expected: TanStack Router will regenerate `routeTree.gen.ts` on next dev start; typecheck may warn about unknown routes until then. Address any real type errors.

**Step 3: Lint**

```bash
pnpm lint
```

Fix any issues with `pnpm lint:fix`.

**Step 4: Commit**

```bash
git add packages/web/src/routes/auth/slack.tsx packages/web/src/routes/auth/callback.tsx packages/web/src/routes/login.tsx
git commit -m "feat(web): add /auth/slack and /auth/callback routes, update login button"
```

---

## Task 4: Update environment variables

**Files:**
- Modify: `.env.example`
- Modify: `.env` (your local copy — not committed)

**Step 1: Update `.env.example`**

Change:
```
SLACK_REDIRECT_URI=https://localhost:3001/auth/callback
```
To:
```
SLACK_REDIRECT_URI=https://localhost:3000/auth/callback
```

Add two new `VITE_` variables (needed by the web app server functions):
```
VITE_SLACK_CLIENT_ID=           # same value as SLACK_CLIENT_ID
VITE_SLACK_REDIRECT_URI=https://localhost:3000/auth/callback
```

Note: `VITE_` prefix makes these available via `import.meta.env` in TanStack Start server functions. They are only read server-side (inside `createServerFn`), so there is no security issue exposing the client ID.

**Step 2: Update your local `.env`**

Copy the new keys from `.env.example` into your local `.env` and fill in the values.

**Step 3: Update Slack app settings**

In your Slack app at https://api.slack.com/apps:
- OAuth & Permissions → Redirect URLs: replace `https://localhost:3001/auth/callback` with `https://localhost:3000/auth/callback`

**Step 4: Commit `.env.example`**

```bash
git add .env.example
git commit -m "chore: update SLACK_REDIRECT_URI to web app port, add VITE_ oauth vars"
```

---

## Task 5: Remove dead code from Hono `auth.ts`

**Files:**
- Modify: `packages/server/src/routes/auth.ts`

The `/auth/slack` and `/auth/callback` Hono routes are now dead code. Remove them. Keep only `/auth/logout`.

**Step 1: Replace `packages/server/src/routes/auth.ts`**

```typescript
import { SESSION_COOKIE_MAX_AGE_SECONDS } from "@music-player/shared";
import { Hono } from "hono";
import { deleteCookie, getCookie } from "hono/cookie";
import { WEB_APP_URL } from "../lib/config.js";
import db from "../lib/db.js";

const app = new Hono();

// ─── POST /auth/logout ───────────────────────────────────────────
app.post("/logout", (c) => {
  const sessionId = getCookie(c, "session_id");

  if (sessionId) {
    db.prepare("DELETE FROM sessions WHERE id = ?").run(sessionId);
    deleteCookie(c, "session_id", { path: "/" });
  }

  return c.redirect(`${WEB_APP_URL}/login`);
});

export { app as authRoutes };
```

Also remove unused imports from `config.ts` if they are now only used in `auth.ts` — check if `OAUTH_STATE_MAX_AGE_SECONDS`, `SESSION_DURATION_MS`, `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `SLACK_REDIRECT_URI` are still needed elsewhere. `SESSION_DURATION_MS` is used in `internal.ts`. The Slack vars are now used in `internal.ts` too.

**Step 2: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Fix any issues.

**Step 3: Commit**

```bash
git add packages/server/src/routes/auth.ts
git commit -m "refactor(server): remove /auth/slack and /auth/callback, OAuth now handled by web app"
```

---

## Task 6: End-to-end verification

**Step 1: Start both servers**

```bash
pnpm dev
```

**Step 2: Test the full flow**

1. Visit `https://localhost:3000/` — should redirect to `/login`
2. Click "Sign in with Slack" — should navigate to `/auth/slack`, which redirects to Slack
3. Authorize in Slack — Slack redirects to `https://localhost:3000/auth/callback?code=...&state=...`
4. Web app exchanges code, sets `session_id` cookie on port 3000, redirects to `/`
5. `/` loads with user — no more 307 redirect loop
6. Logout works — redirects to `/login`

**Step 3: Type-check all packages**

```bash
pnpm -r typecheck
```

Expected: No errors.
