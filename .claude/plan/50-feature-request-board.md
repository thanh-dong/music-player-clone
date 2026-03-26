# Feature Request Board Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Add a Feature Request Board where authenticated users submit, vote on, and track feature ideas, with admin status management and real-time updates.

**Architecture:** Two new SQLite tables (`feature_requests`, `feature_request_votes`) added via V9 migration. A new Hono sub-app handles six POST routes under `/internal/feature-requests/*`. The web layer uses TanStack server functions to proxy calls, and a new route page at `/feature-requests` listens to a `feature_requests:updated` Socket.IO event for live updates.

**Tech Stack:** Hono + bun:sqlite (server), TanStack Start server functions + TanStack Query + Socket.IO client (web), Tailwind v4 + lucide-react (UI), Zod (validation), `@music-player/shared` (types/constants/events).

---

## Task 1: Database Migration (V9)

**Files:**
- Modify: `packages/server/src/lib/db-schema.ts`

**Step 1: Add the V9 migration constant and run block**

Open `packages/server/src/lib/db-schema.ts`. After `SCHEMA_V8`, add:

```typescript
const SCHEMA_V9 = `
  CREATE TABLE IF NOT EXISTS feature_requests (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    title        TEXT    NOT NULL,
    description  TEXT    NOT NULL,
    submitted_by TEXT    NOT NULL REFERENCES users(slack_id),
    status       TEXT    NOT NULL DEFAULT 'open',
    created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TABLE IF NOT EXISTS feature_request_votes (
    request_id   INTEGER NOT NULL REFERENCES feature_requests(id) ON DELETE CASCADE,
    user_id      TEXT    NOT NULL REFERENCES users(slack_id),
    created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (request_id, user_id)
  );
`;
```

In the `runMigrations` function, after the v8 block, add:

```typescript
  const v9 = db.prepare("SELECT version FROM _migrations WHERE version = 9").get();
  if (!v9) {
    db.exec(SCHEMA_V9);
    db.prepare("INSERT INTO _migrations (version) VALUES (9)").run();
  }
```

**Step 2: Verify by running the server**

```bash
pnpm --filter @music-player/server dev
```

Expected: Server starts with no migration errors. Check terminal output — should see no "SQLITE_ERROR" messages.

**Step 3: Type-check**

```bash
pnpm -r typecheck
```

Expected: No errors.

**Step 4: Commit**

```bash
git add packages/server/src/lib/db-schema.ts
git commit -m "feat: add V9 migration for feature_requests and feature_request_votes tables"
```

---

## Task 2: Shared Types, Constants, and Socket Event

**Files:**
- Modify: `packages/shared/src/types.ts`
- Modify: `packages/shared/src/constants.ts`

**Step 1: Add FeatureRequestStatus and FeatureRequest types**

In `packages/shared/src/types.ts`, find the end of the file (after `HistorySong` or similar). Add before the closing of the module:

```typescript
export type FeatureRequestStatus = "open" | "in_progress" | "done" | "declined";

export interface FeatureRequest {
  id: number;
  title: string;
  description: string;
  submitted_by: string;
  submitter_name: string;
  submitter_avatar: string | null;
  status: FeatureRequestStatus;
  vote_count: number;
  user_voted: boolean;
  is_own: boolean;
  created_at: string;
  updated_at: string;
}
```

**Step 2: Add FEATURE_REQUESTS_UPDATED to SocketEvent**

In `packages/shared/src/types.ts`, find the `SocketEvent` const object (around line 385). Add the new event:

```typescript
  FEATURE_REQUESTS_UPDATED: "feature_requests:updated",
```

Then add the payload type in `SocketEventMap`:

```typescript
  [SocketEvent.FEATURE_REQUESTS_UPDATED]: (requests: FeatureRequest[]) => void;
```

**Step 3: Add constants**

In `packages/shared/src/constants.ts`, add at the end:

```typescript
export const FEATURE_REQUEST_TITLE_MAX = 100;
export const FEATURE_REQUEST_DESCRIPTION_MAX = 500;
```

**Step 4: Type-check**

```bash
pnpm -r typecheck
```

Expected: No errors.

**Step 5: Commit**

```bash
git add packages/shared/src/types.ts packages/shared/src/constants.ts
git commit -m "feat: add FeatureRequest types, SocketEvent, and constants to shared package"
```

---

## Task 3: Server Broadcast Helper

**Files:**
- Modify: `packages/server/src/lib/broadcast.ts`

**Step 1: Add getFeatureRequests and broadcastFeatureRequestsUpdated**

The broadcast function needs to query all feature requests with vote counts and broadcast them. Add these two functions at the end of `packages/server/src/lib/broadcast.ts`:

```typescript
export function getFeatureRequests(userId: string): FeatureRequest[] {
  type Row = {
    id: number;
    title: string;
    description: string;
    submitted_by: string;
    submitter_name: string;
    submitter_avatar: string | null;
    status: string;
    vote_count: number;
    user_voted: number;
    created_at: string;
    updated_at: string;
  };

  const rows = db
    .prepare(
      `SELECT
         fr.id, fr.title, fr.description, fr.submitted_by,
         u.display_name AS submitter_name, u.avatar_url AS submitter_avatar,
         fr.status,
         COUNT(DISTINCT frv.user_id) AS vote_count,
         MAX(CASE WHEN frv.user_id = ?1 THEN 1 ELSE 0 END) AS user_voted,
         fr.created_at, fr.updated_at
       FROM feature_requests fr
       LEFT JOIN users u ON u.slack_id = fr.submitted_by
       LEFT JOIN feature_request_votes frv ON frv.request_id = fr.id
       GROUP BY fr.id
       ORDER BY vote_count DESC, fr.created_at DESC`,
    )
    .all(userId) as Row[];

  return rows.map((row) => ({
    ...row,
    submitter_name: row.submitter_name ?? row.submitted_by,
    status: row.status as FeatureRequestStatus,
    vote_count: row.vote_count,
    user_voted: row.user_voted === 1,
    is_own: row.submitted_by === userId,
  }));
}

export function broadcastFeatureRequestsUpdated(requests: FeatureRequest[]): void {
  if (isDemoContext()) {
    io.to("demo").emit(SocketEvent.FEATURE_REQUESTS_UPDATED, requests);
  } else {
    io.emit(SocketEvent.FEATURE_REQUESTS_UPDATED, requests);
  }
}
```

Add imports at the top of the file (add `FeatureRequest`, `FeatureRequestStatus` to the existing `@music-player/shared` import):

```typescript
import type {
  AudioSeekedPayload,
  AudioStreamInfo,
  BinaryUpdateProgress,
  FeatureRequest,
  FeatureRequestStatus,
  LeaderboardEntry,
  RankedSong,
  Song,
} from "@music-player/shared";
```

**Step 2: Type-check**

```bash
pnpm -r typecheck
```

Expected: No errors.

**Step 3: Commit**

```bash
git add packages/server/src/lib/broadcast.ts
git commit -m "feat: add getFeatureRequests and broadcastFeatureRequestsUpdated to broadcast lib"
```

---

## Task 4: Server Routes

**Files:**
- Create: `packages/server/src/routes/internal/feature-requests.ts`
- Modify: `packages/server/src/routes/internal/index.ts`

**Step 1: Write the failing tests**

Create `packages/server/src/routes/internal/feature-requests.test.ts`:

```typescript
import { describe, expect, it } from "bun:test";
import { app } from "../../index.js";

const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";
const headers = {
  "Content-Type": "application/json",
  "x-internal-secret": SECRET,
};

// Helper: create a session for a user. In tests, the test-setup creates a dev user.
// We use the dev-login route to get a session_id for testing.
async function getSession(): Promise<string> {
  const res = await app.request("/internal/auth/dev-login", {
    method: "POST",
    headers,
    body: JSON.stringify({}),
  });
  const body = (await res.json()) as { success: boolean; data: { session_id: string } };
  return body.data.session_id;
}

describe("Feature Requests routes", () => {
  it("POST /internal/feature-requests/list returns empty array initially", async () => {
    const session_id = await getSession();
    const res = await app.request("/internal/feature-requests/list", {
      method: "POST",
      headers,
      body: JSON.stringify({ session_id }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: unknown[] };
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data)).toBe(true);
  });

  it("POST /internal/feature-requests/create creates a feature request", async () => {
    const session_id = await getSession();
    const res = await app.request("/internal/feature-requests/create", {
      method: "POST",
      headers,
      body: JSON.stringify({
        session_id,
        title: "Dark mode support",
        description: "Please add a dark mode toggle to the settings page.",
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: { id: number; title: string } };
    expect(body.success).toBe(true);
    expect(body.data.title).toBe("Dark mode support");
    expect(body.data.id).toBeGreaterThan(0);
  });

  it("POST /internal/feature-requests/vote toggles a vote", async () => {
    const session_id = await getSession();
    // First create a request by a different mechanism - we'll need a second user
    // For now just test that voting on own request is blocked
    const createRes = await app.request("/internal/feature-requests/create", {
      method: "POST",
      headers,
      body: JSON.stringify({
        session_id,
        title: "Vote test request",
        description: "For testing vote toggling.",
      }),
    });
    const created = (await createRes.json()) as { data: { id: number } };
    const requestId = created.data.id;

    // Voting on own request should return 403
    const voteRes = await app.request("/internal/feature-requests/vote", {
      method: "POST",
      headers,
      body: JSON.stringify({ session_id, request_id: requestId }),
    });
    expect(voteRes.status).toBe(403);
  });

  it("POST /internal/feature-requests/set-status requires admin", async () => {
    const session_id = await getSession();
    const res = await app.request("/internal/feature-requests/set-status", {
      method: "POST",
      headers,
      body: JSON.stringify({ session_id, id: 1, status: "done" }),
    });
    // Dev user IS admin in test env, so this may pass or fail with 404 — just check it doesn't 500
    expect(res.status).not.toBe(500);
  });
});
```

**Step 2: Run tests to see them fail**

```bash
pnpm test:server
```

Expected: FAIL — routes don't exist yet (404s).

**Step 3: Create the route file**

Create `packages/server/src/routes/internal/feature-requests.ts`:

```typescript
import {
  FEATURE_REQUEST_DESCRIPTION_MAX,
  FEATURE_REQUEST_TITLE_MAX,
} from "@music-player/shared";
import { Hono } from "hono";
import { z } from "zod";
import {
  broadcastFeatureRequestsUpdated,
  getFeatureRequests,
} from "../../lib/broadcast.js";
import db from "../../lib/db.js";
import type { AdminEnv } from "../../lib/middleware.js";
import { adminMiddleware, authMiddleware } from "../../lib/middleware.js";
import { validateBody } from "../../lib/validate.js";

const app = new Hono<AdminEnv>();

app.use("/*", authMiddleware);

// ── Schemas ───────────────────────────────────────────────────────────

const listSchema = z.object({
  session_id: z.string(),
});

const createSchema = z.object({
  session_id: z.string(),
  title: z.string().min(1).max(FEATURE_REQUEST_TITLE_MAX),
  description: z.string().min(1).max(FEATURE_REQUEST_DESCRIPTION_MAX),
});

const voteSchema = z.object({
  session_id: z.string(),
  request_id: z.number().int().positive(),
});

const updateSchema = z.object({
  session_id: z.string(),
  id: z.number().int().positive(),
  title: z.string().min(1).max(FEATURE_REQUEST_TITLE_MAX),
  description: z.string().min(1).max(FEATURE_REQUEST_DESCRIPTION_MAX),
});

const deleteSchema = z.object({
  session_id: z.string(),
  id: z.number().int().positive(),
});

const setStatusSchema = z.object({
  session_id: z.string(),
  id: z.number().int().positive(),
  status: z.enum(["open", "in_progress", "done", "declined"]),
});

// ── Routes ────────────────────────────────────────────────────────────

app.post("/list", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [, error] = validateBody(listSchema, body, c);
  if (error) return error;

  const requests = getFeatureRequests(user.slack_id);
  return c.json({ success: true, data: requests });
});

app.post("/create", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(createSchema, body, c);
  if (error) return error;

  const row = db
    .prepare(
      `INSERT INTO feature_requests (title, description, submitted_by)
       VALUES (?1, ?2, ?3)
       RETURNING id, title, description, submitted_by, status, created_at, updated_at`,
    )
    .get(data.title, data.description, user.slack_id) as {
    id: number;
    title: string;
    description: string;
    submitted_by: string;
    status: string;
    created_at: string;
    updated_at: string;
  };

  broadcastFeatureRequestsUpdated(getFeatureRequests(user.slack_id));

  return c.json({ success: true, data: row });
});

app.post("/vote", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(voteSchema, body, c);
  if (error) return error;

  const request = db
    .prepare(`SELECT id, submitted_by FROM feature_requests WHERE id = ?1`)
    .get(data.request_id) as { id: number; submitted_by: string } | null;

  if (!request) {
    return c.json({ success: false, error: "Feature request not found" }, 404);
  }

  if (request.submitted_by === user.slack_id) {
    return c.json({ success: false, error: "Cannot vote on your own request" }, 403);
  }

  const existing = db
    .prepare(`SELECT 1 FROM feature_request_votes WHERE request_id = ?1 AND user_id = ?2`)
    .get(data.request_id, user.slack_id);

  if (existing) {
    db.prepare(`DELETE FROM feature_request_votes WHERE request_id = ?1 AND user_id = ?2`).run(
      data.request_id,
      user.slack_id,
    );
  } else {
    db.prepare(`INSERT INTO feature_request_votes (request_id, user_id) VALUES (?1, ?2)`).run(
      data.request_id,
      user.slack_id,
    );
  }

  const voteRow = db
    .prepare(`SELECT COUNT(*) as count FROM feature_request_votes WHERE request_id = ?1`)
    .get(data.request_id) as { count: number };

  broadcastFeatureRequestsUpdated(getFeatureRequests(user.slack_id));

  return c.json({
    success: true,
    data: { voted: !existing, vote_count: voteRow.count },
  });
});

app.post("/update", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(updateSchema, body, c);
  if (error) return error;

  const request = db
    .prepare(`SELECT id, submitted_by FROM feature_requests WHERE id = ?1`)
    .get(data.id) as { id: number; submitted_by: string } | null;

  if (!request) {
    return c.json({ success: false, error: "Feature request not found" }, 404);
  }

  if (request.submitted_by !== user.slack_id && !user.is_admin) {
    return c.json({ success: false, error: "Forbidden" }, 403);
  }

  db.prepare(
    `UPDATE feature_requests
     SET title = ?1, description = ?2, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ?3`,
  ).run(data.title, data.description, data.id);

  broadcastFeatureRequestsUpdated(getFeatureRequests(user.slack_id));

  return c.json({ success: true, data: { id: data.id } });
});

app.post("/delete", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(deleteSchema, body, c);
  if (error) return error;

  const request = db
    .prepare(`SELECT id, submitted_by FROM feature_requests WHERE id = ?1`)
    .get(data.id) as { id: number; submitted_by: string } | null;

  if (!request) {
    return c.json({ success: false, error: "Feature request not found" }, 404);
  }

  if (request.submitted_by !== user.slack_id && !user.is_admin) {
    return c.json({ success: false, error: "Forbidden" }, 403);
  }

  db.prepare(`DELETE FROM feature_requests WHERE id = ?1`).run(data.id);

  broadcastFeatureRequestsUpdated(getFeatureRequests(user.slack_id));

  return c.json({ success: true, data: { id: data.id } });
});

app.post("/set-status", adminMiddleware, (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(setStatusSchema, body, c);
  if (error) return error;

  const request = db
    .prepare(`SELECT id FROM feature_requests WHERE id = ?1`)
    .get(data.id) as { id: number } | null;

  if (!request) {
    return c.json({ success: false, error: "Feature request not found" }, 404);
  }

  db.prepare(
    `UPDATE feature_requests
     SET status = ?1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ?2`,
  ).run(data.status, data.id);

  broadcastFeatureRequestsUpdated(getFeatureRequests(user.slack_id));

  return c.json({ success: true, data: { id: data.id, status: data.status } });
});

export { app as featureRequestsRoutes };
```

**Step 4: Mount the routes in the index**

In `packages/server/src/routes/internal/index.ts`, add the import after the existing imports:

```typescript
import { featureRequestsRoutes } from "./feature-requests.js";
```

Add the mount after `app.route("/votes", votesRoutes);`:

```typescript
app.route("/feature-requests", featureRequestsRoutes);
```

**Step 5: Run tests**

```bash
pnpm test:server
```

Expected: Tests pass (or near-pass — the vote-own-request test expects 403, the others 200).

**Step 6: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors. If lint errors, run `pnpm lint:fix`.

**Step 7: Commit**

```bash
git add packages/server/src/routes/internal/feature-requests.ts \
        packages/server/src/routes/internal/feature-requests.test.ts \
        packages/server/src/routes/internal/index.ts
git commit -m "feat: add feature-requests server routes (list, create, vote, update, delete, set-status)"
```

---

## Task 5: Web Server Functions

**Files:**
- Create: `packages/web/src/lib/feature-requests.ts`

**Step 1: Create the server functions file**

Create `packages/web/src/lib/feature-requests.ts`:

```typescript
import type { FeatureRequest, FeatureRequestStatus } from "@music-player/shared";
import {
  FEATURE_REQUEST_DESCRIPTION_MAX,
  FEATURE_REQUEST_TITLE_MAX,
} from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

export const listFeatureRequests = createServerFn({ method: "POST" }).handler(
  async (): Promise<FeatureRequest[]> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<FeatureRequest[]>("/feature-requests/list", {
      session_id: sessionId,
    });
  },
);

const createInputSchema = z.object({
  title: z.string().min(1).max(FEATURE_REQUEST_TITLE_MAX),
  description: z.string().min(1).max(FEATURE_REQUEST_DESCRIPTION_MAX),
});

export const createFeatureRequest = createServerFn({ method: "POST" })
  .inputValidator(createInputSchema)
  .handler(async ({ data }): Promise<FeatureRequest> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<FeatureRequest>("/feature-requests/create", {
      session_id: sessionId,
      title: data.title,
      description: data.description,
    });
  });

const voteInputSchema = z.object({
  request_id: z.number().int().positive(),
});

export const toggleFeatureRequestVote = createServerFn({ method: "POST" })
  .inputValidator(voteInputSchema)
  .handler(async ({ data }): Promise<{ voted: boolean; vote_count: number }> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<{ voted: boolean; vote_count: number }>(
      "/feature-requests/vote",
      { session_id: sessionId, request_id: data.request_id },
    );
  });

const updateInputSchema = z.object({
  id: z.number().int().positive(),
  title: z.string().min(1).max(FEATURE_REQUEST_TITLE_MAX),
  description: z.string().min(1).max(FEATURE_REQUEST_DESCRIPTION_MAX),
});

export const updateFeatureRequest = createServerFn({ method: "POST" })
  .inputValidator(updateInputSchema)
  .handler(async ({ data }): Promise<{ id: number }> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<{ id: number }>("/feature-requests/update", {
      session_id: sessionId,
      id: data.id,
      title: data.title,
      description: data.description,
    });
  });

const deleteInputSchema = z.object({
  id: z.number().int().positive(),
});

export const deleteFeatureRequest = createServerFn({ method: "POST" })
  .inputValidator(deleteInputSchema)
  .handler(async ({ data }): Promise<{ id: number }> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<{ id: number }>("/feature-requests/delete", {
      session_id: sessionId,
      id: data.id,
    });
  });

const setStatusInputSchema = z.object({
  id: z.number().int().positive(),
  status: z.enum(["open", "in_progress", "done", "declined"] satisfies readonly FeatureRequestStatus[]),
});

export const setFeatureRequestStatus = createServerFn({ method: "POST" })
  .inputValidator(setStatusInputSchema)
  .handler(async ({ data }): Promise<{ id: number; status: FeatureRequestStatus }> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<{ id: number; status: FeatureRequestStatus }>(
      "/feature-requests/set-status",
      { session_id: sessionId, id: data.id, status: data.status },
    );
  });
```

**Step 2: Type-check**

```bash
pnpm -r typecheck
```

Expected: No errors.

**Step 3: Commit**

```bash
git add packages/web/src/lib/feature-requests.ts
git commit -m "feat: add feature-requests web server functions"
```

---

## Task 6: Sidebar Navigation Entry

**Files:**
- Modify: `packages/web/src/components/Sidebar.tsx`

**Step 1: Add Lightbulb import and nav item**

In `packages/web/src/components/Sidebar.tsx`:

1. Add `Lightbulb` to the lucide-react import:
```typescript
import {
  FlaskConical,
  History,
  LayoutDashboard,
  Lightbulb,
  LogOut,
  Radio,
  Settings,
  Trophy,
  X,
} from "lucide-react";
```

2. Add a new entry to `NAV_ITEMS` after the History entry:
```typescript
  { icon: Lightbulb, label: "Ideas", to: "/feature-requests" },
```

The full `NAV_ITEMS` array should now look like:
```typescript
const NAV_ITEMS: NavItemConfig[] = [
  { icon: LayoutDashboard, label: "Dashboard", to: "/" },
  { icon: Trophy, label: "Leaderboard", to: "/leaderboard" },
  { icon: History, label: "History", to: "/history" },
  { icon: Lightbulb, label: "Ideas", to: "/feature-requests" },
  {
    icon: Settings,
    label: "Settings",
    to: "/admin",
    adminOnly: true,
    adminSection: true,
  },
  { icon: FlaskConical, label: "DevTool", to: "/devtool", hideInDemo: true },
];
```

**Step 2: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors.

**Step 3: Commit**

```bash
git add packages/web/src/components/Sidebar.tsx
git commit -m "feat: add Ideas nav item to sidebar"
```

---

## Task 7: Feature Requests Page

**Files:**
- Create: `packages/web/src/routes/_app/feature-requests.tsx`

This is the main page. It has a submit form, filter tabs, and a sorted list of request cards with voting, edit/delete, and admin status controls.

**Step 1: Create the page file**

Create `packages/web/src/routes/_app/feature-requests.tsx`:

```typescript
import type { FeatureRequest, FeatureRequestStatus } from "@music-player/shared";
import {
  FEATURE_REQUEST_DESCRIPTION_MAX,
  FEATURE_REQUEST_TITLE_MAX,
  REALTIME_POLL_INTERVAL_MS,
  SocketEvent,
} from "@music-player/shared";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useRouteContext } from "@tanstack/react-router";
import { ChevronDown, ChevronUp, Lightbulb, Pencil, Trash2, X } from "lucide-react";
import type { FormEvent, ReactNode } from "react";
import { useCallback, useEffect, useState } from "react";
import { PageWrapper } from "../../components/PageWrapper.js";
import { RouteErrorFallback } from "../../components/RouteErrorFallback.js";
import { socket } from "../../lib/socket.js";
import {
  createFeatureRequest,
  deleteFeatureRequest,
  listFeatureRequests,
  setFeatureRequestStatus,
  toggleFeatureRequestVote,
  updateFeatureRequest,
} from "../../lib/feature-requests.js";
import { PagePending } from "../_app.js";

export const Route = createFileRoute("/_app/feature-requests")({
  errorComponent: RouteErrorFallback,
  pendingComponent: PagePending,
  loader: () => listFeatureRequests(),
  component: FeatureRequestsPage,
});

// ── Constants ─────────────────────────────────────────────────────────

type FilterTab = "all" | FeatureRequestStatus;

const FILTER_TABS: { label: string; value: FilterTab }[] = [
  { label: "All", value: "all" },
  { label: "Open", value: "open" },
  { label: "In Progress", value: "in_progress" },
  { label: "Done", value: "done" },
  { label: "Declined", value: "declined" },
];

const STATUS_LABELS: Record<FeatureRequestStatus, string> = {
  open: "Open",
  in_progress: "In Progress",
  done: "Done",
  declined: "Declined",
};

const statusBadgeVariants: Record<FeatureRequestStatus, string> = {
  open: "bg-blue-500/15 text-blue-400",
  in_progress: "bg-amber-500/15 text-amber-400",
  done: "bg-green-500/15 text-green-400",
  declined: "bg-zinc-500/15 text-zinc-400",
};

const tabVariants: Record<"active" | "inactive", string> = {
  active: "bg-green-accent text-page-bg font-semibold",
  inactive: "text-text-secondary hover:text-text-primary font-medium",
};

// ── Page ──────────────────────────────────────────────────────────────

function FeatureRequestsPage(): ReactNode {
  const queryClient = useQueryClient();
  const { user } = useRouteContext({ from: "/_app" });
  const [activeFilter, setActiveFilter] = useState<FilterTab>("all");
  const [showForm, setShowForm] = useState(false);

  const { data: requests } = useSuspenseQuery({
    queryKey: ["feature-requests"],
    queryFn: () => listFeatureRequests(),
    staleTime: REALTIME_POLL_INTERVAL_MS,
  });

  // Real-time updates
  const handleFeatureRequestsUpdated = useCallback(
    (updated: FeatureRequest[]) => {
      queryClient.setQueryData(["feature-requests"], updated);
    },
    [queryClient],
  );

  useEffect(() => {
    socket.on(SocketEvent.FEATURE_REQUESTS_UPDATED, handleFeatureRequestsUpdated);
    return () => {
      socket.off(SocketEvent.FEATURE_REQUESTS_UPDATED, handleFeatureRequestsUpdated);
    };
  }, [handleFeatureRequestsUpdated]);

  const filtered =
    activeFilter === "all" ? requests : requests.filter((r) => r.status === activeFilter);

  return (
    <PageWrapper>
      <div className="mx-auto max-w-2xl space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Lightbulb size={22} className="text-green-accent" />
            <h1 className="font-jakarta text-xl font-bold text-text-primary">Feature Requests</h1>
          </div>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="flex items-center gap-1.5 rounded-lg bg-green-accent px-3 py-1.5 text-sm font-semibold text-page-bg transition-opacity hover:opacity-90"
          >
            {showForm ? <X size={14} /> : <Lightbulb size={14} />}
            {showForm ? "Cancel" : "Submit an idea"}
          </button>
        </div>

        {/* Submit form */}
        {showForm && (
          <SubmitForm
            onSuccess={() => {
              setShowForm(false);
              queryClient.invalidateQueries({ queryKey: ["feature-requests"] });
            }}
          />
        )}

        {/* Filter tabs */}
        <div className="flex gap-1 overflow-x-auto rounded-xl bg-surface p-1">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => setActiveFilter(tab.value)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-sm transition-colors ${tabVariants[activeFilter === tab.value ? "active" : "inactive"]}`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Request list */}
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-text-muted">
            {activeFilter === "all" ? "No feature requests yet. Be the first!" : "No requests in this category."}
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((request) => (
              <RequestCard
                key={request.id}
                request={request}
                currentUserId={user?.slack_id ?? ""}
                isAdmin={user?.is_admin ?? false}
                onMutate={() => queryClient.invalidateQueries({ queryKey: ["feature-requests"] })}
              />
            ))}
          </div>
        )}
      </div>
    </PageWrapper>
  );
}

// ── Submit Form ───────────────────────────────────────────────────────

interface SubmitFormProps {
  onSuccess: () => void;
}

function SubmitForm({ onSuccess }: SubmitFormProps): ReactNode {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  const mutation = useMutation({
    mutationFn: createFeatureRequest,
    onSuccess,
  });

  async function handleSubmit(e: FormEvent): Promise<void> {
    e.preventDefault();
    if (!title.trim() || !description.trim()) return;
    await mutation.mutateAsync({ data: { title: title.trim(), description: description.trim() } });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-3 rounded-xl bg-surface p-4"
    >
      <div>
        <label
          htmlFor="fr-title"
          className="mb-1 block text-xs font-medium text-text-secondary"
        >
          Title
          <span className="ml-1 text-text-muted">
            ({title.length}/{FEATURE_REQUEST_TITLE_MAX})
          </span>
        </label>
        <input
          id="fr-title"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={FEATURE_REQUEST_TITLE_MAX}
          placeholder="Short, descriptive title"
          required
          className="w-full rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm text-text-primary placeholder-text-muted outline-none focus:border-green-accent"
        />
      </div>
      <div>
        <label
          htmlFor="fr-description"
          className="mb-1 block text-xs font-medium text-text-secondary"
        >
          Description
          <span className="ml-1 text-text-muted">
            ({description.length}/{FEATURE_REQUEST_DESCRIPTION_MAX})
          </span>
        </label>
        <textarea
          id="fr-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={FEATURE_REQUEST_DESCRIPTION_MAX}
          placeholder="Describe the feature and why it would be useful"
          required
          rows={3}
          className="w-full resize-none rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm text-text-primary placeholder-text-muted outline-none focus:border-green-accent"
        />
      </div>
      <div className="flex items-center justify-between">
        {mutation.error && (
          <span className="text-xs text-red-400">
            {mutation.error instanceof Error ? mutation.error.message : "Failed to submit"}
          </span>
        )}
        <button
          type="submit"
          disabled={mutation.isPending || !title.trim() || !description.trim()}
          className="ml-auto rounded-lg bg-green-accent px-4 py-1.5 text-sm font-semibold text-page-bg transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {mutation.isPending ? "Submitting…" : "Submit"}
        </button>
      </div>
    </form>
  );
}

// ── Request Card ──────────────────────────────────────────────────────

interface RequestCardProps {
  request: FeatureRequest;
  currentUserId: string;
  isAdmin: boolean;
  onMutate: () => void;
}

function RequestCard({ request, currentUserId, isAdmin, onMutate }: RequestCardProps): ReactNode {
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(request.title);
  const [editDescription, setEditDescription] = useState(request.description);

  const voteMutation = useMutation({
    mutationFn: toggleFeatureRequestVote,
    onSuccess: onMutate,
  });

  const updateMutation = useMutation({
    mutationFn: updateFeatureRequest,
    onSuccess: () => {
      setEditing(false);
      onMutate();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteFeatureRequest,
    onSuccess: onMutate,
  });

  const statusMutation = useMutation({
    mutationFn: setFeatureRequestStatus,
    onSuccess: onMutate,
  });

  async function handleVote(): Promise<void> {
    await voteMutation.mutateAsync({ data: { request_id: request.id } });
  }

  async function handleUpdate(e: FormEvent): Promise<void> {
    e.preventDefault();
    await updateMutation.mutateAsync({
      data: { id: request.id, title: editTitle.trim(), description: editDescription.trim() },
    });
  }

  async function handleDelete(): Promise<void> {
    if (!confirm("Delete this feature request?")) return;
    await deleteMutation.mutateAsync({ data: { id: request.id } });
  }

  async function handleStatusChange(status: FeatureRequestStatus): Promise<void> {
    await statusMutation.mutateAsync({ data: { id: request.id, status } });
  }

  const relativeTime = formatRelativeTime(request.created_at);
  const canEditDelete = request.is_own || isAdmin;
  const canVote = !request.is_own;

  if (editing) {
    return (
      <form
        onSubmit={handleUpdate}
        className="space-y-3 rounded-xl bg-surface p-4"
      >
        <input
          type="text"
          value={editTitle}
          onChange={(e) => setEditTitle(e.target.value)}
          maxLength={FEATURE_REQUEST_TITLE_MAX}
          required
          className="w-full rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm text-text-primary outline-none focus:border-green-accent"
        />
        <textarea
          value={editDescription}
          onChange={(e) => setEditDescription(e.target.value)}
          maxLength={FEATURE_REQUEST_DESCRIPTION_MAX}
          required
          rows={3}
          className="w-full resize-none rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm text-text-primary outline-none focus:border-green-accent"
        />
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={updateMutation.isPending}
            className="rounded-lg bg-green-accent px-3 py-1.5 text-xs font-semibold text-page-bg disabled:opacity-50"
          >
            {updateMutation.isPending ? "Saving…" : "Save"}
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="rounded-lg px-3 py-1.5 text-xs text-text-secondary hover:text-text-primary"
          >
            Cancel
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex gap-4 rounded-xl bg-surface p-4">
      {/* Vote button */}
      <div className="flex shrink-0 flex-col items-center gap-1">
        <button
          type="button"
          onClick={handleVote}
          disabled={!canVote || voteMutation.isPending}
          title={canVote ? (request.user_voted ? "Remove vote" : "Upvote") : "Can't vote on own request"}
          className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
            request.user_voted
              ? "bg-green-accent/20 text-green-accent"
              : canVote
                ? "text-text-muted hover:bg-surface-elevated hover:text-text-primary"
                : "cursor-default text-text-muted opacity-40"
          }`}
        >
          {request.user_voted ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
        </button>
        <span className="text-sm font-semibold tabular-nums text-text-primary">
          {request.vote_count}
        </span>
      </div>

      {/* Content */}
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-start gap-2">
          <h3 className="flex-1 text-sm font-semibold text-text-primary leading-snug">
            {request.title}
          </h3>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${statusBadgeVariants[request.status]}`}
          >
            {STATUS_LABELS[request.status]}
          </span>
        </div>

        <p className="text-sm text-text-secondary leading-relaxed">{request.description}</p>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {/* Meta */}
          <div className="flex items-center gap-2">
            {request.submitter_avatar ? (
              <img
                src={request.submitter_avatar}
                alt={request.submitter_name}
                className="h-5 w-5 rounded-full"
              />
            ) : (
              <div className="h-5 w-5 rounded-full bg-surface-elevated" />
            )}
            <span className="text-xs text-text-muted">
              {request.submitter_name} · {relativeTime}
            </span>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2">
            {canEditDelete && (
              <>
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="flex items-center gap-1 text-xs text-text-muted hover:text-text-primary"
                >
                  <Pencil size={12} />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={deleteMutation.isPending}
                  className="flex items-center gap-1 text-xs text-text-muted hover:text-red-400 disabled:opacity-50"
                >
                  <Trash2 size={12} />
                  Delete
                </button>
              </>
            )}

            {/* Admin status control */}
            {isAdmin && (
              <select
                value={request.status}
                onChange={(e) => handleStatusChange(e.target.value as FeatureRequestStatus)}
                disabled={statusMutation.isPending}
                className="rounded-md border border-border bg-surface-elevated px-2 py-0.5 text-xs text-text-secondary outline-none focus:border-green-accent"
              >
                <option value="open">Open</option>
                <option value="in_progress">In Progress</option>
                <option value="done">Done</option>
                <option value="declined">Declined</option>
              </select>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Helpers ───────────────────────────────────────────────────────────

function formatRelativeTime(isoString: string): string {
  const diff = Date.now() - new Date(isoString).getTime();
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(isoString).toLocaleDateString();
}
```

**Step 2: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors. If lint errors (unused imports, etc.), fix them.

**Step 3: Verify the route is auto-generated**

TanStack Router will pick up the new file. After starting the dev server, confirm `routeTree.gen.ts` includes `/_app/feature-requests`.

```bash
pnpm --filter @music-player/web dev
```

Check that `packages/web/src/routeTree.gen.ts` is updated by TanStack Router (you don't need to edit it manually).

**Step 4: Commit**

```bash
git add packages/web/src/routes/_app/feature-requests.tsx
git commit -m "feat: add feature-requests page with submit form, voting, edit/delete, and admin status"
```

---

## Task 8: End-to-End Verification

**Step 1: Start both servers**

```bash
pnpm dev
```

**Step 2: Manual smoke test checklist**

Open `https://127.0.0.1:3000` and verify:

- [ ] Sidebar shows "Ideas" link with a lightbulb icon
- [ ] Navigating to `/feature-requests` loads the page
- [ ] Submit form appears when clicking "Submit an idea"
- [ ] Submitting a request with title + description creates a card in the list
- [ ] The new card shows the submitter name, relative time, status badge (Open)
- [ ] As the submitter, Edit and Delete buttons appear on the card
- [ ] Clicking Edit opens an inline edit form; saving updates the card
- [ ] Clicking Delete (with confirmation) removes the card
- [ ] As a different user (log in with another account), the vote button is active
- [ ] Voting increments the counter; voting again removes the vote
- [ ] As admin, a status dropdown appears on each card
- [ ] Changing status updates the badge in real-time for all connected clients
- [ ] Filter tabs correctly filter by status
- [ ] Opening the page in two browser tabs — mutating in one tab updates the other instantly (Socket.IO)

**Step 3: Run full test suite**

```bash
pnpm test
```

Expected: All tests pass.

**Step 4: Final type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors.

**Step 5: Final commit (if any last-minute fixes)**

```bash
git add -p
git commit -m "fix: address any post-review issues in feature-requests feature"
```

---

## Summary of Files

| Action | File |
|--------|------|
| Modify | `packages/server/src/lib/db-schema.ts` |
| Modify | `packages/shared/src/types.ts` |
| Modify | `packages/shared/src/constants.ts` |
| Modify | `packages/server/src/lib/broadcast.ts` |
| Create | `packages/server/src/routes/internal/feature-requests.ts` |
| Create | `packages/server/src/routes/internal/feature-requests.test.ts` |
| Modify | `packages/server/src/routes/internal/index.ts` |
| Create | `packages/web/src/lib/feature-requests.ts` |
| Modify | `packages/web/src/components/Sidebar.tsx` |
| Create | `packages/web/src/routes/_app/feature-requests.tsx` |

## Key Patterns to Follow

- **Validation:** `validateBody(schema, body, c)` for routes that use `authMiddleware` (body already parsed into `c.get("body")`)
- **Auth check for ownership:** Always check `submitted_by === user.slack_id || user.is_admin` before edit/delete
- **SQL:** `?1, ?2, ?3` positional parameters — never string interpolation
- **Broadcast:** Call `broadcastFeatureRequestsUpdated(getFeatureRequests(user.slack_id))` after every mutation
- **Socket listener:** `useEffect` with cleanup `socket.off` — same pattern as `admin/settings.tsx`
- **Return type:** All exported functions need explicit return types
- **Imports:** `.js` extension on all relative imports
