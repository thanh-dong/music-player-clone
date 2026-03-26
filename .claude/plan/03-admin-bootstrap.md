# Admin Role System + Bootstrap Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Implement the admin role system where the first admin is seeded via `ADMIN_SLACK_ID` env var, and admins can grant/revoke admin status for other users.

**Architecture:** The server gets two new internal routes (`/admin/users/list` and `/admin/users/set-admin`) behind an auth+admin middleware chain. The auth middleware resolves the session to a user, then the admin middleware checks super-admin status or `is_admin` flag. The web side gets an admin guard server function, an `/admin` redirect route, and eventually the `/admin/users` page (task 09, out of scope here). The `ADMIN_SLACK_ID` env var acts as an immutable super-admin override — this user is always admin regardless of DB state and cannot be demoted.

**Tech Stack:** Hono (server routes + middleware), bun:sqlite (queries), Zod (validation), TanStack Start (server functions + routes), `@music-player/shared` (types + constants)

---

## Task 1: Add `ADMIN_SLACK_ID` to `.env.example`

**Files:**
- Modify: `.env.example`

**Step 1: Update `.env.example`**

Add a descriptive comment for `ADMIN_SLACK_ID`. The variable already exists in `.env.example` but needs a comment explaining its purpose.

```
# Current line:
ADMIN_SLACK_ID=

# Change to:
ADMIN_SLACK_ID=U0123456789    # Slack user ID of the super admin (always treated as admin)
```

**Step 2: Commit**

```bash
git add .env.example
git commit -m "docs: add ADMIN_SLACK_ID description to .env.example"
```

---

## Task 2: Add Auth Middleware to Resolve Session User

**Files:**
- Create: `packages/server/src/lib/middleware.ts`
- Modify: `packages/server/src/routes/internal.ts`

The task spec calls for `adminMiddleware` that reads `c.get('user')` — but the current internal routes have no auth middleware that sets a user on context. We need to create an `authMiddleware` that resolves the session from the request body, then an `adminMiddleware` that checks admin status. Both new internal admin routes will use both middlewares.

However, the existing `/internal/auth/me` route reads session_id from the request body itself. The new admin routes will also receive session_id in the body (the web server functions will forward it). We need a middleware that:

1. Reads `session_id` from the JSON body
2. Looks up the user via session
3. Sets the user on the Hono context for downstream handlers
4. Handles super-admin override logic

**Important design note:** Hono's `c.req.json()` consumes the body stream. To allow both middleware and route handler to read the body, we must parse it once in middleware and set it on context. We'll use Hono's `c.set()` / `c.get()` with a typed variable map.

**Step 1: Create `packages/server/src/lib/middleware.ts`**

```typescript
// packages/server/src/lib/middleware.ts
import type { Context, Next } from "hono";
import { ADMIN_SLACK_ID } from "./config.js";
import db from "./db.js";

export interface AuthenticatedUser {
  slack_id: string;
  display_name: string;
  avatar_url: string | null;
  email: string | null;
  is_admin: boolean;
}

/**
 * Middleware that resolves session_id from JSON body to a user.
 * Sets 'user' and 'body' on the Hono context.
 * Requires the request body to contain { session_id: string }.
 */
export async function authMiddleware(c: Context, next: Next): Promise<Response | void> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: "Invalid JSON body" }, 400);
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("session_id" in body) ||
    typeof (body as Record<string, unknown>).session_id !== "string"
  ) {
    return c.json({ success: false, error: "session_id is required" }, 400);
  }

  const sessionId = (body as Record<string, unknown>).session_id as string;
  const now = new Date().toISOString();

  const row = db
    .prepare(
      `SELECT u.slack_id, u.display_name, u.avatar_url, u.email, u.is_admin
       FROM sessions s
       JOIN users u ON u.slack_id = s.user_id
       WHERE s.id = ?1 AND s.expires_at > ?2`,
    )
    .get(sessionId, now) as {
    slack_id: string;
    display_name: string;
    avatar_url: string | null;
    email: string | null;
    is_admin: number;
  } | null;

  if (!row) {
    return c.json({ success: false, error: "Unauthorized" }, 401);
  }

  const isSuperAdmin = row.slack_id === ADMIN_SLACK_ID;

  const user: AuthenticatedUser = {
    slack_id: row.slack_id,
    display_name: row.display_name,
    avatar_url: row.avatar_url,
    email: row.email,
    is_admin: row.is_admin === 1 || isSuperAdmin,
  };

  c.set("user", user);
  c.set("body", body);
  await next();
}

/**
 * Middleware that requires the authenticated user to be an admin.
 * Must be used after authMiddleware.
 */
export async function adminMiddleware(c: Context, next: Next): Promise<Response | void> {
  const user = c.get("user") as AuthenticatedUser | undefined;

  if (!user) {
    return c.json({ success: false, error: "Unauthorized" }, 401);
  }

  if (!user.is_admin) {
    return c.json({ success: false, error: "Forbidden" }, 403);
  }

  await next();
}
```

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: PASS

**Step 3: Lint**

Run: `pnpm lint`
Expected: PASS (or warnings only)

**Step 4: Commit**

```bash
git add packages/server/src/lib/middleware.ts
git commit -m "feat(server): add auth and admin middleware"
```

---

## Task 3: Add Admin User List Route

**Files:**
- Modify: `packages/server/src/routes/internal.ts`

Add `POST /internal/admin/users/list` route. This route:
- Is gated by `authMiddleware` + `adminMiddleware`
- Returns all users with `slack_id`, `display_name`, `avatar_url`, `email`, `is_admin`
- The `is_admin` field should reflect super-admin override (if slack_id matches `ADMIN_SLACK_ID`, always true)

**Step 1: Add the admin routes to `internal.ts`**

Add imports at the top of `packages/server/src/routes/internal.ts`:

```typescript
import { ADMIN_SLACK_ID } from "../lib/config.js";
import { adminMiddleware, authMiddleware } from "../lib/middleware.js";
import type { AuthenticatedUser } from "../lib/middleware.js";
```

Then add the route group after the existing `/auth/me` route:

```typescript
// ─── Admin Routes ───────────────────────────────────────────
app.use("/admin/*", authMiddleware, adminMiddleware);

app.post("/admin/users/list", async (c) => {
  const rows = db
    .prepare(
      `SELECT slack_id, display_name, avatar_url, email, is_admin
       FROM users
       ORDER BY display_name ASC`,
    )
    .all() as Array<{
    slack_id: string;
    display_name: string;
    avatar_url: string | null;
    email: string | null;
    is_admin: number;
  }>;

  const users = rows.map((row) => ({
    slack_id: row.slack_id,
    display_name: row.display_name,
    avatar_url: row.avatar_url,
    email: row.email,
    is_admin: row.is_admin === 1 || row.slack_id === ADMIN_SLACK_ID,
  }));

  return c.json({ success: true, data: users });
});
```

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: PASS

**Step 3: Lint and fix**

Run: `pnpm lint:fix`
Expected: PASS

**Step 4: Commit**

```bash
git add packages/server/src/routes/internal.ts
git commit -m "feat(server): add POST /internal/admin/users/list route"
```

---

## Task 4: Add Admin Set-Admin Route

**Files:**
- Modify: `packages/server/src/routes/internal.ts`

Add `POST /internal/admin/users/set-admin` route. This route:
- Is already gated by the `/admin/*` middleware from Task 3
- Input: `{ session_id: string, target_slack_id: string, is_admin: boolean }`
- Rejects if `target_slack_id === ADMIN_SLACK_ID` (super admin cannot be demoted)
- Updates `is_admin` in users table

**Step 1: Add the set-admin schema and route**

Add the Zod schema at module scope (near other schemas):

```typescript
const setAdminSchema = z.object({
  session_id: z.string(),
  target_slack_id: z.string(),
  is_admin: z.boolean(),
});
```

Add the route after the `/admin/users/list` route:

```typescript
app.post("/admin/users/set-admin", async (c) => {
  const body = c.get("body") as Record<string, unknown>;
  const result = setAdminSchema.safeParse(body);
  if (!result.success) {
    return c.json({ success: false, error: result.error.issues[0].message }, 400);
  }

  const { target_slack_id, is_admin } = result.data;

  // Super admin cannot be demoted
  if (target_slack_id === ADMIN_SLACK_ID) {
    return c.json({ success: false, error: "Cannot modify super admin" }, 403);
  }

  // Verify target user exists
  const targetUser = db
    .prepare("SELECT slack_id FROM users WHERE slack_id = ?1")
    .get(target_slack_id) as { slack_id: string } | null;

  if (!targetUser) {
    return c.json({ success: false, error: "User not found" }, 404);
  }

  db.prepare("UPDATE users SET is_admin = ?1 WHERE slack_id = ?2").run(
    is_admin ? 1 : 0,
    target_slack_id,
  );

  return c.json({ success: true, data: { slack_id: target_slack_id, is_admin } });
});
```

**Important:** We use `c.get("body")` instead of `validate()` because the body was already consumed by `authMiddleware`. The middleware stored the parsed body on context via `c.set("body", body)`.

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: PASS

**Step 3: Lint and fix**

Run: `pnpm lint:fix`
Expected: PASS

**Step 4: Commit**

```bash
git add packages/server/src/routes/internal.ts
git commit -m "feat(server): add POST /internal/admin/users/set-admin route"
```

---

## Task 5: Add Admin Types to Shared Package

**Files:**
- Modify: `packages/shared/src/types.ts`
- Modify: `packages/shared/src/index.ts` (if needed for re-exports)

Add types used by the admin system across web and server.

**Step 1: Add `AdminUserRow` type to `packages/shared/src/types.ts`**

```typescript
/** User data returned by admin user list endpoint */
export interface AdminUserRow {
  slack_id: string;
  display_name: string;
  avatar_url: string | null;
  email: string | null;
  is_admin: boolean;
}
```

**Step 2: Verify re-export in `packages/shared/src/index.ts`**

Check that `index.ts` re-exports everything from `types.ts`. If it uses `export * from "./types.js"`, nothing to do. Otherwise add the export.

**Step 3: Type-check**

Run: `pnpm -r typecheck`
Expected: PASS

**Step 4: Commit**

```bash
git add packages/shared/src/types.ts packages/shared/src/index.ts
git commit -m "feat(shared): add AdminUserRow type"
```

---

## Task 6: Add Admin Server Functions to Web

**Files:**
- Create: `packages/web/src/lib/admin.ts`

Create server functions that the web admin pages will use. These proxy to the internal API.

**Step 1: Create `packages/web/src/lib/admin.ts`**

```typescript
// packages/web/src/lib/admin.ts
import type { AdminUserRow } from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

/**
 * Server function: checks if current user is admin.
 * Returns the AuthUser if admin, or null if not.
 * Used as a guard in admin route loaders.
 */
export const requireAdmin = createServerFn().handler(async () => {
  const sessionId = getCookie("session_id");
  if (!sessionId) return null;

  try {
    const users = await forwardToServer<AdminUserRow[]>("/admin/users/list", {
      session_id: sessionId,
    });
    // If the request succeeded, the user is an admin (server enforces this)
    return { isAdmin: true as const };
  } catch {
    return null;
  }
});

/**
 * Fetch all users (admin only).
 */
export const listUsers = createServerFn().handler(async () => {
  const sessionId = getCookie("session_id");
  if (!sessionId) throw new Error("Not authenticated");

  return forwardToServer<AdminUserRow[]>("/admin/users/list", {
    session_id: sessionId,
  });
});

const setAdminInputSchema = z.object({
  target_slack_id: z.string(),
  is_admin: z.boolean(),
});

/**
 * Set admin status for a user (admin only).
 */
export const setAdmin = createServerFn({ method: "POST" })
  .validator(setAdminInputSchema)
  .handler(async ({ data }) => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");

    return forwardToServer<{ slack_id: string; is_admin: boolean }>(
      "/admin/users/set-admin",
      { session_id: sessionId, ...data },
    );
  });
```

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: PASS

**Important:** If the `createServerFn` API uses `.validator()` instead of `.inputValidator()`, adjust accordingly. Check the existing `auth.ts` pattern — the current `getAuthUser` uses `createServerFn().handler()` with no validator since it takes no input.

**Step 3: Lint**

Run: `pnpm lint`
Expected: PASS

**Step 4: Commit**

```bash
git add packages/web/src/lib/admin.ts
git commit -m "feat(web): add admin server functions (requireAdmin, listUsers, setAdmin)"
```

---

## Task 7: Add Admin Route Guard and `/admin` Redirect Route

**Files:**
- Create: `packages/web/src/routes/admin/index.tsx`

The `/admin` route acts as a redirect to `/admin/users`. It's protected by the admin guard. TanStack Router will auto-generate the route tree entry.

**Step 1: Create the admin route directory**

```bash
mkdir -p packages/web/src/routes/admin
```

**Step 2: Create `packages/web/src/routes/admin/index.tsx`**

```tsx
// packages/web/src/routes/admin/index.tsx
import { createFileRoute, redirect } from "@tanstack/react-router";
import { requireAdmin } from "../../lib/admin.js";

export const Route = createFileRoute("/admin/")({
  beforeLoad: async ({ context }) => {
    if (!context.user) {
      throw redirect({ to: "/login" });
    }
    const result = await requireAdmin();
    if (!result) {
      throw redirect({ to: "/" });
    }
  },
  loader: () => {
    throw redirect({ to: "/admin/users" });
  },
  component: () => null,
});
```

**Step 3: Run the dev server briefly to generate the route tree**

Run: `pnpm --filter @music-player/web dev`

Wait for the route tree to regenerate (TanStack Router auto-generates `routeTree.gen.ts` on file change). Then stop the dev server.

Alternatively check if there's a codegen command in `package.json`.

**Step 4: Type-check**

Run: `pnpm -r typecheck`
Expected: PASS

**Step 5: Commit**

```bash
git add packages/web/src/routes/admin/
git commit -m "feat(web): add /admin route with admin guard and redirect to /admin/users"
```

---

## Task 8: Verify `is_admin` Super-Admin Override in Auth/Me

**Files:**
- Modify: `packages/server/src/routes/internal.ts` (if needed)

The existing `POST /internal/auth/me` route already returns `is_admin` from the DB. We need to verify it applies the super-admin override: if the user's `slack_id` matches `ADMIN_SLACK_ID`, `is_admin` should always be `true` in the response, even if the DB has `is_admin = 0`.

**Step 1: Check the existing `/auth/me` route response**

Current code at line 75:
```typescript
is_admin: row.is_admin === 1,
```

This does NOT apply the super-admin override. We need to change it to:

```typescript
is_admin: row.is_admin === 1 || row.slack_id === ADMIN_SLACK_ID,
```

**Step 2: Add the `ADMIN_SLACK_ID` import**

The file already imports from `"../lib/config.js"` but only `INTERNAL_API_SECRET`. Add `ADMIN_SLACK_ID`:

Change:
```typescript
import { INTERNAL_API_SECRET } from "../lib/config.js";
```
To:
```typescript
import { ADMIN_SLACK_ID, INTERNAL_API_SECRET } from "../lib/config.js";
```

(This import may already be added in Task 3. If so, this step is already done.)

**Step 3: Update the is_admin line in `/auth/me` response**

Change line 75 from:
```typescript
      is_admin: row.is_admin === 1,
```
To:
```typescript
      is_admin: row.is_admin === 1 || row.slack_id === ADMIN_SLACK_ID,
```

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: PASS

**Step 5: Commit**

```bash
git add packages/server/src/routes/internal.ts
git commit -m "fix(server): apply ADMIN_SLACK_ID super-admin override in /auth/me response"
```

---

## Task 9: Full Integration Verification

**Files:** None (verification only)

**Step 1: Type-check all packages**

Run: `pnpm -r typecheck`
Expected: All packages pass with zero errors.

**Step 2: Lint all packages**

Run: `pnpm lint`
Expected: No errors (warnings acceptable).

**Step 3: Verify file structure**

Confirm these files exist:
- `packages/server/src/lib/middleware.ts` — authMiddleware + adminMiddleware
- `packages/server/src/routes/internal.ts` — updated with admin routes
- `packages/shared/src/types.ts` — has AdminUserRow
- `packages/web/src/lib/admin.ts` — admin server functions
- `packages/web/src/routes/admin/index.tsx` — admin route guard

**Step 4: Verify acceptance criteria**

- [x] `ADMIN_SLACK_ID` user is treated as admin even if DB `is_admin = 0` (super-admin override in middleware + auth/me)
- [x] Non-admin visiting `/admin/*` is redirected to `/` (beforeLoad guard in route)
- [x] Admin can promote another user to admin (`/admin/users/set-admin` with `is_admin: true`)
- [x] Admin can demote another admin except `ADMIN_SLACK_ID` (`set-admin` rejects if target is super admin)
- [x] Attempt to demote `ADMIN_SLACK_ID` returns 403
- [x] `pnpm -r typecheck` passes

---

## Summary of All Changes

| # | Description | Files |
|---|-------------|-------|
| 1 | Add `ADMIN_SLACK_ID` description to `.env.example` | `.env.example` |
| 2 | Auth + admin middleware | `packages/server/src/lib/middleware.ts` (new) |
| 3 | Admin user list route | `packages/server/src/routes/internal.ts` |
| 4 | Admin set-admin route | `packages/server/src/routes/internal.ts` |
| 5 | AdminUserRow shared type | `packages/shared/src/types.ts` |
| 6 | Admin server functions for web | `packages/web/src/lib/admin.ts` (new) |
| 7 | `/admin` redirect route | `packages/web/src/routes/admin/index.tsx` (new) |
| 8 | Super-admin override in auth/me | `packages/server/src/routes/internal.ts` |
| 9 | Full integration verification | (no file changes) |
