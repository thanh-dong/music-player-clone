# Refactor internal.ts into Domain-Specific Route Files

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Split the 2,229-line `packages/server/src/routes/internal.ts` monolith into ~8 focused route files grouped by domain, preserving identical logic and all existing tests.

**Architecture:** Each domain becomes a Hono sub-app exported from its own file. The parent `internal.ts` shrinks to ~40 lines: secret middleware, shared helpers (`validate`/`validateBody`), and `app.route()` mounts. Tests already import from `../index.js` so no test changes needed — only the test for the `internal.play-song` endpoints needs updating since it imports helpers directly.

**Tech Stack:** Hono sub-apps, Zod validation, bun:sqlite, Socket.IO broadcasts

---

## Strategy

### Domain Groupings (8 files)

| New File | Routes | Current Lines | Est. Lines |
|---|---|---|---|
| `internal/auth.ts` | `/auth/me`, `/auth/logout`, `/auth/exchange`, `/auth/dev-login` | 119-175, 935-1060 | ~180 |
| `internal/admin-users.ts` | `/admin/users/*`, `/admin/settings/*` | 178-242, 1955-1975 | ~90 |
| `internal/admin-blacklist.ts` | `/admin/blacklist/*` (songs + genres) | 243-440 | ~200 |
| `internal/admin-flagged.ts` | `/admin/flagged/*` (list, resolve, detail, bulk) | 439-668 | ~230 |
| `internal/admin-playlist.ts` | `/admin/playlist/*` (play, pause, resume, seek, stop, remove, reorder), `/admin/songs/import-playlist` | 669-934, 1134-1179 | ~310 |
| `internal/songs.ts` | `/songs/*` (search, preview, add, today-count, recent, flag, flag-count, unflag) | 1061-1213, 1388-1510 | ~280 |
| `internal/votes.ts` | `/votes/*` (toggle, songs-today, my-votes-today) | 1214-1387 | ~175 |
| `internal/playlist.ts` | `/playlist/*` (today, mark-played, report-unplayable, now-playing) | 1583-1891 | ~310 |
| `internal/gamification.ts` | `/skips/*`, `/achievements/*`, `/leaderboard/*`, `/dashboard/*`, `/history/*` | 1511-1582, 1892-2229 | ~350 |

### What Stays in `internal.ts` (~50 lines)
- Secret middleware (`X-Internal-Secret` check)
- `validate()` and `validateBody()` helpers (exported for sub-apps)
- `app.route()` mounts for all sub-apps
- `app.route("/demo", demoRoutes)` (existing)

### Key Rules
1. **Zero logic changes** — pure mechanical move of code
2. **No test modifications** — tests import from `../index.js`, routes are mounted at same paths
3. **Each task = one file extraction** — extract, typecheck, lint, run tests, commit
4. **Middleware stays correct** — `authMiddleware`/`adminMiddleware` applied at same scope

---

## Prerequisite: Shared Helpers

The `validate()` and `validateBody()` functions are used by ALL route files. They must be extracted to a shared location first.

---

### Task 1: Extract validate helpers to shared lib

**Files:**
- Create: `packages/server/src/lib/validate.ts`
- Modify: `packages/server/src/routes/internal.ts`

**Step 1: Create the validate helpers file**

```typescript
// packages/server/src/lib/validate.ts
import type { Context } from "hono";
import type { ZodSchema } from "zod";

export async function validate<T>(
  schema: ZodSchema<T>,
  c: Context,
): Promise<[T, null] | [null, Response]> {
  const body = await c.req.json();
  const result = schema.safeParse(body);
  if (!result.success) {
    return [null, c.json({ success: false, error: result.error.issues[0].message }, 400)];
  }
  return [result.data, null];
}

export function validateBody<T>(
  schema: ZodSchema<T>,
  body: unknown,
  c: Context,
): [T, null] | [null, Response] {
  const result = schema.safeParse(body);
  if (!result.success) {
    return [null, c.json({ success: false, error: result.error.issues[0].message }, 400)];
  }
  return [result.data, null];
}
```

**Step 2: Update `internal.ts` to import from the new file**

Replace the two function definitions (lines 95-117) with:
```typescript
import { validate, validateBody } from "../lib/validate.js";
```

Delete the `validate` and `validateBody` function bodies from `internal.ts`.

**Step 3: Typecheck, lint, run tests**

```bash
pnpm -r typecheck && pnpm lint && pnpm test:server
```

Expected: All pass — identical logic, just moved.

**Step 4: Commit**

```bash
git add packages/server/src/lib/validate.ts packages/server/src/routes/internal.ts
git commit -m "refactor: extract validate helpers to shared lib"
```

---

### Task 2: Create `internal/` directory and scaffold `internal.ts` as router hub

**Files:**
- Create: `packages/server/src/routes/internal/` directory
- Rename: `packages/server/src/routes/internal.ts` → `packages/server/src/routes/internal/index.ts`
- Modify: `packages/server/src/index.ts` (update import path if needed)

**Step 1: Create directory and move file**

```bash
mkdir -p packages/server/src/routes/internal
mv packages/server/src/routes/internal.ts packages/server/src/routes/internal/index.ts
```

**Step 2: Verify the import in `packages/server/src/index.ts`**

The existing import is:
```typescript
import { internalRoutes } from "./routes/internal.js";
```

With the directory structure, TypeScript resolves `./routes/internal.js` to `./routes/internal/index.ts` automatically. **No change needed** to `index.ts`.

However, the relative imports inside the moved file change depth. All `../lib/` imports become `../../lib/`:

Update ALL relative imports in `packages/server/src/routes/internal/index.ts`:
- `../lib/` → `../../lib/`
- `./demo.js` → `../demo.js`

**Step 3: Typecheck, lint, run tests**

```bash
pnpm -r typecheck && pnpm lint && pnpm test:server
```

**Step 4: Commit**

```bash
git add packages/server/src/routes/internal/ packages/server/src/index.ts
git commit -m "refactor: move internal.ts into internal/ directory"
```

---

### Task 3: Extract auth routes

**Files:**
- Create: `packages/server/src/routes/internal/auth.ts`
- Modify: `packages/server/src/routes/internal/index.ts` (remove auth code, add mount)

**Step 1: Create `auth.ts`**

Extract these route handlers from `index.ts`:
- `POST /auth/me` (line 125-175)
- `POST /auth/logout` (line 941-955)
- `POST /auth/exchange` (line 956-1027)
- `POST /auth/dev-login` (line 1030-1060)

The sub-app handles paths relative to where it's mounted. Since the parent mounts with `app.route("/auth", authRoutes)`, the sub-app paths are `/me`, `/logout`, `/exchange`, `/dev-login`.

```typescript
// packages/server/src/routes/internal/auth.ts
import { Hono } from "hono";
import { z } from "zod";
// ... copy all imports needed by auth routes
import { validate } from "../../lib/validate.js";

const app = new Hono();

// Paste all 4 auth route handlers here with paths shortened:
// app.post("/auth/me", ...) → app.post("/me", ...)
// app.post("/auth/logout", ...) → app.post("/logout", ...)
// app.post("/auth/exchange", ...) → app.post("/exchange", ...)
// app.post("/auth/dev-login", ...) → app.post("/dev-login", ...)

export { app as authRoutes };
```

**Step 2: Update `index.ts`**

Add at top:
```typescript
import { authRoutes } from "./auth.js";
```

Replace the auth route section with:
```typescript
app.route("/auth", authRoutes);
```

Remove all auth route code from `index.ts` (the handlers, schemas, and auth-specific imports that are no longer needed).

**Step 3: Typecheck, lint, run tests**

```bash
pnpm -r typecheck && pnpm lint && pnpm test:server
```

All existing `internal.auth-exchange.test.ts` and other auth tests should still pass — they hit `POST /internal/auth/exchange` via `../index.js`.

**Step 4: Commit**

```bash
git add packages/server/src/routes/internal/auth.ts packages/server/src/routes/internal/index.ts
git commit -m "refactor: extract auth routes to internal/auth.ts"
```

---

### Task 4: Extract admin-users routes

**Files:**
- Create: `packages/server/src/routes/internal/admin-users.ts`
- Modify: `packages/server/src/routes/internal/index.ts`

**What to extract:**
- `POST /admin/users/list` (line 182-212)
- `POST /admin/users/set-admin` (line 213-242)
- `GET /admin/settings` (line 1961-1967)
- `POST /admin/settings/update` (line 1968-1975)

Mount as: `app.route("/admin", adminUsersRoutes)` — sub-app paths: `/users/list`, `/users/set-admin`, `/settings`, `/settings/update`.

**Important:** The admin middleware `app.use("/admin/*", authMiddleware, adminMiddleware)` in `index.ts` already covers all `/admin/*` routes. The sub-app inherits this. Do NOT duplicate the middleware in the sub-app.

**Step 1-4:** Same pattern as Task 3.

**Commit:** `refactor: extract admin-users routes to internal/admin-users.ts`

---

### Task 5: Extract admin-blacklist routes

**Files:**
- Create: `packages/server/src/routes/internal/admin-blacklist.ts`
- Modify: `packages/server/src/routes/internal/index.ts`

**What to extract:**
- `POST /admin/blacklist/songs/list` (line 249-279)
- `POST /admin/blacklist/songs/add` (line 280-333)
- `POST /admin/blacklist/songs/remove` (line 334-360)
- `POST /admin/blacklist/genres/list` (line 361-381)
- `POST /admin/blacklist/genres/set` (line 382-438)

Mount as: `app.route("/admin/blacklist", adminBlacklistRoutes)` — sub-app paths: `/songs/list`, `/songs/add`, etc.

**Step 1-4:** Same pattern.

**Commit:** `refactor: extract admin-blacklist routes to internal/admin-blacklist.ts`

---

### Task 6: Extract admin-flagged routes

**Files:**
- Create: `packages/server/src/routes/internal/admin-flagged.ts`
- Modify: `packages/server/src/routes/internal/index.ts`

**What to extract:**
- `POST /admin/flagged/list` (line 445-504)
- `POST /admin/flagged/resolve` (line 505-567)
- `POST /admin/flagged/detail` (line 568-612)
- `POST /admin/flagged/bulk-resolve` (line 613-668)

Mount as: `app.route("/admin/flagged", adminFlaggedRoutes)` — sub-app paths: `/list`, `/resolve`, `/detail`, `/bulk-resolve`.

**Step 1-4:** Same pattern.

**Commit:** `refactor: extract admin-flagged routes to internal/admin-flagged.ts`

---

### Task 7: Extract admin-playlist routes

**Files:**
- Create: `packages/server/src/routes/internal/admin-playlist.ts`
- Modify: `packages/server/src/routes/internal/index.ts`

**What to extract:**
- `POST /admin/playlist/play-song` (line 677-781)
- `POST /admin/playlist/pause` (line 782-795)
- `POST /admin/playlist/resume` (line 796-808)
- `POST /admin/playlist/seek` (line 809-841)
- `POST /admin/playlist/stop` (line 842-861)
- `POST /admin/playlist/remove-song` (line 862-891)
- `POST /admin/playlist/reorder` (line 892-934)
- `POST /admin/songs/import-playlist` (line 1134-1179)

Mount as: `app.route("/admin/playlist", adminPlaylistRoutes)` — sub-app paths: `/play-song`, `/pause`, `/resume`, `/seek`, `/stop`, `/remove-song`, `/reorder`.

**Special:** The import-playlist route is at `/admin/songs/import-playlist`. Either:
- Mount it separately as `/admin/songs` sub-app, OR
- Include it in admin-playlist since it's admin + playlist-related, mounted at `/admin` level with path `/songs/import-playlist`

Recommended: Mount admin-playlist at `/admin` so it can handle both `/playlist/*` and `/songs/import-playlist`.

**Step 1-4:** Same pattern.

**Commit:** `refactor: extract admin-playlist routes to internal/admin-playlist.ts`

---

### Task 8: Extract songs routes

**Files:**
- Create: `packages/server/src/routes/internal/songs.ts`
- Modify: `packages/server/src/routes/internal/index.ts`

**What to extract:**
- `POST /songs/search` (line 1071-1083)
- `POST /songs/preview` (line 1084-1117)
- `app.use("/songs/add", authMiddleware)` + `POST /songs/add` (line 1118-1133)
- `app.use("/songs/today-count", authMiddleware)` + `POST /songs/today-count` (line 1180-1193)
- `app.use("/songs/recent", authMiddleware)` + `POST /songs/recent` (line 1194-1213)
- `app.use("/songs/flag", authMiddleware)` + `POST /songs/flag` (line 1390-1452)
- `POST /songs/flag-count` (line 1453-1463)
- `app.use("/songs/unflag", authMiddleware)` + `POST /songs/unflag` (line 1466-1510)

Mount as: `app.route("/songs", songsRoutes)` — sub-app applies its own `authMiddleware` on protected paths.

**Important:** Some song routes require auth, some don't (search, preview don't). The sub-app must apply `authMiddleware` per-route using `app.use()` within the sub-app, just as the current code does.

**Step 1-4:** Same pattern.

**Commit:** `refactor: extract songs routes to internal/songs.ts`

---

### Task 9: Extract votes routes

**Files:**
- Create: `packages/server/src/routes/internal/votes.ts`
- Modify: `packages/server/src/routes/internal/index.ts`

**What to extract:**
- `app.use("/votes/*", authMiddleware)` (line 1216)
- `POST /votes/toggle` (line 1222-1272)
- `POST /votes/songs-today` (line 1281-1371)
- `POST /votes/my-votes-today` (line 1372-1387)

Mount as: `app.route("/votes", votesRoutes)` — sub-app applies `authMiddleware` via `app.use("/*", authMiddleware)`.

**Step 1-4:** Same pattern.

**Commit:** `refactor: extract votes routes to internal/votes.ts`

---

### Task 10: Extract playlist routes

**Files:**
- Create: `packages/server/src/routes/internal/playlist.ts`
- Modify: `packages/server/src/routes/internal/index.ts`

**What to extract:**
- `app.use("/playlist/today", authMiddleware)` + `POST /playlist/today` (line 1585-1694)
- `POST /playlist/mark-played` (line 1701-1746)
- `POST /playlist/report-unplayable` (line 1747-1788)
- `app.use("/playlist/now-playing", authMiddleware)` + `POST /playlist/now-playing` (line 1789-1891)

Mount as: `app.route("/playlist", playlistRoutes)`.

**Step 1-4:** Same pattern.

**Commit:** `refactor: extract playlist routes to internal/playlist.ts`

---

### Task 11: Extract gamification routes (skips, achievements, leaderboard, dashboard, history)

**Files:**
- Create: `packages/server/src/routes/internal/gamification.ts`
- Modify: `packages/server/src/routes/internal/index.ts`

**What to extract:**
- `POST /skips/use` + `POST /skips/status` (line 1518-1582)
- `POST /dashboard/stats` (line 1896-1960)
- `POST /achievements/check` + `POST /achievements/user` (line 1987-2021)
- `POST /leaderboard/rankings` + `POST /leaderboard/achievements` (line 2030-2166)
- `POST /history/dates` + `POST /history/date` (line 2181-2227)

These are all small endpoints (30-150 lines each). Grouping them avoids creating 5 tiny files.

Mount: Multiple `app.route()` calls since paths differ:
```typescript
app.route("/skips", skipsRoutes);       // or mount all at root
app.route("/dashboard", dashboardRoutes);
// etc.
```

OR mount the single gamification sub-app at root `/` and it handles `/skips/*`, `/dashboard/*`, `/achievements/*`, `/leaderboard/*`, `/history/*` internally.

Recommended: Mount at root so the sub-app keeps its own path prefixes.

**Step 1-4:** Same pattern.

**Commit:** `refactor: extract gamification routes to internal/gamification.ts`

---

### Task 12: Clean up `internal/index.ts` — final hub

**Files:**
- Modify: `packages/server/src/routes/internal/index.ts`

After all extractions, `index.ts` should be ~40-50 lines:

```typescript
import { Hono } from "hono";
import type { AdminEnv } from "../../lib/middleware.js";
import { adminMiddleware, authMiddleware } from "../../lib/middleware.js";
import { INTERNAL_API_SECRET } from "../../lib/config.js";
import { demoRoutes } from "../demo.js";
import { authRoutes } from "./auth.js";
import { adminUsersRoutes } from "./admin-users.js";
import { adminBlacklistRoutes } from "./admin-blacklist.js";
import { adminFlaggedRoutes } from "./admin-flagged.js";
import { adminPlaylistRoutes } from "./admin-playlist.js";
import { songsRoutes } from "./songs.js";
import { votesRoutes } from "./votes.js";
import { playlistRoutes } from "./playlist.js";
import { gamificationRoutes } from "./gamification.js";

const app = new Hono<AdminEnv>();

// Secret middleware — all internal routes require X-Internal-Secret
app.use("*", async (c, next) => {
  if (c.req.header("x-internal-secret") !== INTERNAL_API_SECRET) {
    return c.json({ success: false, error: "Forbidden" }, 403);
  }
  await next();
});

// Admin middleware — all /admin/* routes require auth + admin
app.use("/admin/*", authMiddleware, adminMiddleware);

// Mount domain sub-apps
app.route("/demo", demoRoutes);
app.route("/auth", authRoutes);
app.route("/admin", adminUsersRoutes);
app.route("/admin/blacklist", adminBlacklistRoutes);
app.route("/admin/flagged", adminFlaggedRoutes);
app.route("/admin", adminPlaylistRoutes);
app.route("/songs", songsRoutes);
app.route("/votes", votesRoutes);
app.route("/playlist", playlistRoutes);
app.route("", gamificationRoutes);

export { app as internalRoutes };
```

**Step 1: Remove any remaining dead imports from `index.ts`**

**Step 2: Verify no route code remains — only imports and mounts**

**Step 3: Full test suite**

```bash
pnpm -r typecheck && pnpm lint && pnpm test:server
```

**Step 4: Commit**

```bash
git commit -m "refactor: finalize internal route hub (~40 lines)"
```

---

## Verification Checklist

After all tasks:

- [ ] `packages/server/src/routes/internal/index.ts` < 60 lines
- [ ] All 48 tests pass (`pnpm test:server`)
- [ ] `pnpm -r typecheck` — no errors
- [ ] `pnpm lint` — no errors
- [ ] Every endpoint path is identical (no 404s)
- [ ] Middleware (secret, auth, admin) applied at correct scope
- [ ] No duplicated code between files
- [ ] Each sub-app file has explicit return types on exports

## File Structure After Refactor

```
packages/server/src/
├── lib/
│   ├── validate.ts              ← NEW (shared validate helpers)
│   └── ... (existing)
├── routes/
│   ├── internal/
│   │   ├── index.ts             ← Hub (~50 lines, mounts sub-apps)
│   │   ├── auth.ts              ← /auth/* (~180 lines)
│   │   ├── admin-users.ts       ← /admin/users/*, /admin/settings/* (~90 lines)
│   │   ├── admin-blacklist.ts   ← /admin/blacklist/* (~200 lines)
│   │   ├── admin-flagged.ts     ← /admin/flagged/* (~230 lines)
│   │   ├── admin-playlist.ts    ← /admin/playlist/*, /admin/songs/* (~310 lines)
│   │   ├── songs.ts             ← /songs/* (~280 lines)
│   │   ├── votes.ts             ← /votes/* (~175 lines)
│   │   ├── playlist.ts          ← /playlist/* (~310 lines)
│   │   └── gamification.ts      ← /skips/*, /dashboard/*, /achievements/*, /leaderboard/*, /history/* (~350 lines)
│   ├── audio.ts                 (existing, unchanged)
│   ├── demo.ts                  (existing, unchanged)
│   └── slack.ts                 (existing, unchanged)
```
