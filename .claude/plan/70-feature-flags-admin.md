# Feature Flags Admin Panel Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Add a `feature_flags` SQLite table and an `/admin/features` page so admins can toggle user-facing features (starting with Lucky Skip) on/off at runtime; when disabled, the feature is hidden entirely from users.

**Architecture:** A dedicated `feature_flags` table (V17 migration) stores `key`, `enabled`, `label`, `description` per flag, seeded with `lucky_skip` on migration. The server exposes admin CRUD routes and an `isFeatureEnabled()` helper. The skip status endpoint injects `feature_enabled` so the client hides the button in one place (`_app.tsx`) without touching `LuckySkipButton` itself.

**Tech Stack:** bun:sqlite (migrations), Hono sub-app (server routes), TanStack Query + TanStack Router (web), Tailwind v4 (styling), Zod (validation), TypeScript ESM throughout.

---

## Task 1: DB Migration V17 — `feature_flags` table

**Files:**
- Modify: `packages/server/src/lib/db-schema.ts`

### Step 1: Add SCHEMA_V17 constant

In `packages/server/src/lib/db-schema.ts`, after the `SCHEMA_V16` constant (line ~181), add:

```typescript
const SCHEMA_V17 = `
  CREATE TABLE IF NOT EXISTS feature_flags (
    key         TEXT    PRIMARY KEY,
    enabled     INTEGER NOT NULL DEFAULT 1,
    label       TEXT    NOT NULL,
    description TEXT    NOT NULL
  );

  INSERT OR IGNORE INTO feature_flags (key, enabled, label, description)
  VALUES ('lucky_skip', 1, 'Lucky Skip', 'Allow users to skip the current song once per week');
`;
```

### Step 2: Add migration block in `runMigrations()`

After the `v16` block (the last `if (!v16)` block), add:

```typescript
  const v17 = db.prepare("SELECT version FROM _migrations WHERE version = 17").get();
  if (!v17) {
    db.exec(SCHEMA_V17);
    db.prepare("INSERT INTO _migrations (version) VALUES (17)").run();
  }
```

### Step 3: Verify migration runs

Start the server in dev mode briefly:
```bash
pnpm --filter @music-player/server dev
```
Check logs for no errors, then stop (`Ctrl+C`).

### Step 4: Commit

```bash
git add packages/server/src/lib/db-schema.ts
git commit -m "feat(db): add feature_flags table (V17 migration)"
```

---

## Task 2: Shared types — `FeatureFlag` + `FeatureFlagKey` + update `SkipStatus`

**Files:**
- Modify: `packages/shared/src/types.ts`

### Step 1: Add `FeatureFlag` interface and `FeatureFlagKey` type

After the `SkipUseResult` interface (around line 410), add:

```typescript
export interface FeatureFlag {
  key: string;
  enabled: boolean;
  label: string;
  description: string;
}

/** Union of all known feature flag keys. Extend as new flags are added. */
export type FeatureFlagKey = "lucky_skip";
```

### Step 2: Update `SkipStatus` to include `feature_enabled`

Find the existing `SkipStatus` interface (around line 401):

```typescript
export interface SkipStatus {
  used: boolean;
  iso_week: string;
  skip_song_id?: number;
}
```

Replace it with:

```typescript
export interface SkipStatus {
  used: boolean;
  iso_week: string;
  skip_song_id?: number;
  /** Whether the lucky skip feature is enabled by admin. */
  feature_enabled: boolean;
}
```

### Step 3: Type-check

```bash
pnpm -r typecheck
```
Expected: any type errors will surface downstream — leave them for the tasks that fix each file.

### Step 4: Commit

```bash
git add packages/shared/src/types.ts
git commit -m "feat(shared): add FeatureFlag types and feature_enabled to SkipStatus"
```

---

## Task 3: Server — `isFeatureEnabled()` helper

**Files:**
- Create: `packages/server/src/lib/feature-flags.ts`

### Step 1: Write the failing test

Create `packages/server/src/lib/feature-flags.test.ts`:

```typescript
import { describe, expect, it } from "bun:test";

const { default: db } = await import("./db.js");
const { isFeatureEnabled } = await import("./feature-flags.js");

describe("isFeatureEnabled", () => {
  it("returns true for lucky_skip (seeded enabled=1)", () => {
    expect(isFeatureEnabled("lucky_skip")).toBe(true);
  });

  it("returns true for unknown key (safe default)", () => {
    expect(isFeatureEnabled("nonexistent_flag")).toBe(true);
  });

  it("returns false when flag is disabled", () => {
    db.prepare("UPDATE feature_flags SET enabled = 0 WHERE key = ?1").run("lucky_skip");
    expect(isFeatureEnabled("lucky_skip")).toBe(false);
    // Restore
    db.prepare("UPDATE feature_flags SET enabled = 1 WHERE key = ?1").run("lucky_skip");
  });
});
```

### Step 2: Run to verify it fails

```bash
pnpm test:server
```
Expected: fails with "Cannot find module" for `feature-flags.js`.

### Step 3: Implement the helper

Create `packages/server/src/lib/feature-flags.ts`:

```typescript
import db from "./db.js";

/**
 * Returns whether a feature flag is enabled.
 * Defaults to `true` if the key does not exist in the table (safe default = on).
 */
export function isFeatureEnabled(key: string): boolean {
  const row = db
    .prepare("SELECT enabled FROM feature_flags WHERE key = ?1")
    .get(key) as { enabled: number } | null;
  if (row === null) return true;
  return row.enabled === 1;
}
```

### Step 4: Run tests to verify they pass

```bash
pnpm test:server
```
Expected: all 3 new tests pass.

### Step 5: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```
Expected: no errors.

### Step 6: Commit

```bash
git add packages/server/src/lib/feature-flags.ts packages/server/src/lib/feature-flags.test.ts
git commit -m "feat(server): add isFeatureEnabled() helper for feature_flags table"
```

---

## Task 4: Server — admin feature flags routes

**Files:**
- Create: `packages/server/src/routes/internal/admin-feature-flags.ts`
- Create: `packages/server/src/routes/internal/admin-feature-flags.test.ts`
- Modify: `packages/server/src/routes/internal/index.ts`

### Step 1: Write the failing tests

Create `packages/server/src/routes/internal/admin-feature-flags.test.ts`:

```typescript
import { describe, expect, it } from "bun:test";

const { default: app } = await import("../../index.js");
const { default: db } = await import("../../lib/db.js");

const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

function post(path: string, body: unknown): Promise<Response> {
  return Promise.resolve(
    app.fetch(
      new Request(`http://localhost/internal${path}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-internal-secret": SECRET,
        },
        body: JSON.stringify(body),
      }),
    ),
  );
}

async function getAdminSession(): Promise<string> {
  const res = await post("/auth/dev-login", {});
  const body = (await res.json()) as { success: boolean; data: { session_id: string } };
  return body.data.session_id;
}

describe("Admin Feature Flags routes", () => {
  it("POST /internal/admin/feature-flags/list returns all flags", async () => {
    const session_id = await getAdminSession();
    const res = await post("/admin/feature-flags/list", { session_id });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: Array<{ key: string; enabled: boolean; label: string; description: string }>;
    };
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data)).toBe(true);
    const luckySkip = body.data.find((f) => f.key === "lucky_skip");
    expect(luckySkip).toBeDefined();
    expect(typeof luckySkip?.enabled).toBe("boolean");
    expect(luckySkip?.label).toBe("Lucky Skip");
  });

  it("POST /internal/admin/feature-flags/toggle toggles a flag", async () => {
    const session_id = await getAdminSession();

    // Disable lucky_skip
    const disableRes = await post("/admin/feature-flags/toggle", {
      session_id,
      key: "lucky_skip",
      enabled: false,
    });
    expect(disableRes.status).toBe(200);
    const disableBody = (await disableRes.json()) as {
      success: boolean;
      data: { key: string; enabled: boolean };
    };
    expect(disableBody.success).toBe(true);
    expect(disableBody.data.enabled).toBe(false);

    // Re-enable lucky_skip
    const enableRes = await post("/admin/feature-flags/toggle", {
      session_id,
      key: "lucky_skip",
      enabled: true,
    });
    const enableBody = (await enableRes.json()) as {
      success: boolean;
      data: { key: string; enabled: boolean };
    };
    expect(enableBody.data.enabled).toBe(true);
  });

  it("POST /internal/admin/feature-flags/toggle returns 404 for unknown key", async () => {
    const session_id = await getAdminSession();
    const res = await post("/admin/feature-flags/toggle", {
      session_id,
      key: "nonexistent_flag",
      enabled: false,
    });
    expect(res.status).toBe(404);
  });

  it("POST /internal/admin/feature-flags/list returns 403 without auth", async () => {
    const res = await post("/admin/feature-flags/list", { session_id: "invalid" });
    expect(res.status).toBe(403);
  });
});
```

### Step 2: Run to verify tests fail

```bash
pnpm test:server
```
Expected: fails with 404 on the routes.

### Step 3: Implement the route file

Create `packages/server/src/routes/internal/admin-feature-flags.ts`:

```typescript
import type { FeatureFlag } from "@music-player/shared";
import { Hono } from "hono";
import { z } from "zod";
import db from "../../lib/db.js";
import type { AdminEnv } from "../../lib/middleware.js";
import { validateBody } from "../../lib/validate.js";

const app = new Hono<AdminEnv>();

const toggleSchema = z.object({
  key: z.string().min(1),
  enabled: z.boolean(),
});

// ── List all feature flags ───────────────────────────────────────────

app.post("/list", (c): Response => {
  const rows = db
    .prepare("SELECT key, enabled, label, description FROM feature_flags ORDER BY key ASC")
    .all() as Array<{ key: string; enabled: number; label: string; description: string }>;

  const flags: FeatureFlag[] = rows.map((row) => ({
    key: row.key,
    enabled: row.enabled === 1,
    label: row.label,
    description: row.description,
  }));

  return c.json({ success: true, data: flags });
});

// ── Toggle a feature flag ────────────────────────────────────────────

app.post("/toggle", (c): Response => {
  const body = c.get("body");
  const [data, error] = validateBody(toggleSchema, body, c);
  if (error) return error;

  const existing = db
    .prepare("SELECT key FROM feature_flags WHERE key = ?1")
    .get(data.key) as { key: string } | null;

  if (!existing) {
    return c.json({ success: false, error: "Feature flag not found" }, 404);
  }

  db.prepare("UPDATE feature_flags SET enabled = ?1 WHERE key = ?2").run(
    data.enabled ? 1 : 0,
    data.key,
  );

  const updated = db
    .prepare("SELECT key, enabled, label, description FROM feature_flags WHERE key = ?1")
    .get(data.key) as { key: string; enabled: number; label: string; description: string };

  const flag: FeatureFlag = {
    key: updated.key,
    enabled: updated.enabled === 1,
    label: updated.label,
    description: updated.description,
  };

  return c.json({ success: true, data: flag });
});

export { app as adminFeatureFlagsRoutes };
```

### Step 4: Mount routes in `index.ts`

In `packages/server/src/routes/internal/index.ts`:

1. Add import after the existing admin imports (e.g., after `adminVoiceBotRoutes` import):
```typescript
import { adminFeatureFlagsRoutes } from "./admin-feature-flags.js";
```

2. Add mount after the existing admin routes (e.g., after `app.route("/admin", adminScheduleRoutes)`):
```typescript
app.route("/admin/feature-flags", adminFeatureFlagsRoutes);
```

### Step 5: Run tests to verify they pass

```bash
pnpm test:server
```
Expected: all 4 new tests pass.

### Step 6: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```
Expected: no errors.

### Step 7: Commit

```bash
git add packages/server/src/routes/internal/admin-feature-flags.ts \
        packages/server/src/routes/internal/admin-feature-flags.test.ts \
        packages/server/src/routes/internal/index.ts
git commit -m "feat(server): add admin feature flags list/toggle routes"
```

---

## Task 5: Server — inject `feature_enabled` into skip status response

**Files:**
- Modify: `packages/server/src/routes/internal/skips.ts`

### Step 1: Import the helper

At the top of `packages/server/src/routes/internal/skips.ts`, add:

```typescript
import { isFeatureEnabled } from "../../lib/feature-flags.js";
```

### Step 2: Update `POST /status` handler

Find the `app.post("/status", ...)` handler. In the two return statements, add `feature_enabled`:

**When skip has been used:**
```typescript
return c.json({
  success: true,
  data: { used: true, iso_week: isoWeek, skip_song_id: row.song_id, feature_enabled: isFeatureEnabled("lucky_skip") },
});
```

**When skip has not been used:**
```typescript
return c.json({
  success: true,
  data: { used: false, iso_week: isoWeek, feature_enabled: isFeatureEnabled("lucky_skip") },
});
```

The full updated handler looks like:

```typescript
app.post("/status", authMiddleware, (c): Response => {
  const user = c.get("user");
  const body = c.get("body");
  const [, error] = validateBody(skipStatusSchema, body, c);
  if (error) return error;

  const isoWeek = isoWeekHCM();
  const featureEnabled = isFeatureEnabled("lucky_skip");

  const row = db
    .prepare(`SELECT song_id FROM skips WHERE user_id = ?1 AND iso_week = ?2`)
    .get(user.slack_id, isoWeek) as { song_id: number } | null;

  if (row) {
    return c.json({
      success: true,
      data: { used: true, iso_week: isoWeek, skip_song_id: row.song_id, feature_enabled: featureEnabled },
    });
  }

  return c.json({
    success: true,
    data: { used: false, iso_week: isoWeek, feature_enabled: featureEnabled },
  });
});
```

### Step 3: Run tests and type-check

```bash
pnpm test:server && pnpm -r typecheck && pnpm lint
```
Expected: all pass.

### Step 4: Commit

```bash
git add packages/server/src/routes/internal/skips.ts
git commit -m "feat(server): include feature_enabled in skip status response"
```

---

## Task 6: Web — server functions for feature flags

**Files:**
- Create: `packages/web/src/lib/feature-flags.ts`

### Step 1: Create the server functions file

```typescript
import type { FeatureFlag, FeatureFlagKey } from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

/**
 * Fetch all feature flags (admin only).
 */
export const fetchFeatureFlags = createServerFn({ method: "POST" }).handler(
  async (): Promise<FeatureFlag[]> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<FeatureFlag[]>("/admin/feature-flags/list", {
      session_id: sessionId,
    });
  },
);

const toggleFeatureFlagInputSchema = z.object({
  key: z.string().min(1),
  enabled: z.boolean(),
});

/**
 * Toggle a feature flag on or off (admin only).
 */
export const toggleFeatureFlag = createServerFn({ method: "POST" })
  .inputValidator(toggleFeatureFlagInputSchema)
  .handler(async ({ data }): Promise<FeatureFlag> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<FeatureFlag>("/admin/feature-flags/toggle", {
      session_id: sessionId,
      ...data,
    });
  });
```

### Step 2: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```
Expected: no errors.

### Step 3: Commit

```bash
git add packages/web/src/lib/feature-flags.ts
git commit -m "feat(web): add fetchFeatureFlags and toggleFeatureFlag server functions"
```

---

## Task 7: Web — `/admin/features` route page

**Files:**
- Create: `packages/web/src/routes/_app/admin/features.tsx`

### Step 1: Implement the page

```typescript
import type { FeatureFlag } from "@music-player/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { ToggleLeft } from "lucide-react";
import type { ReactNode } from "react";
import { AdminNav } from "../../../components/AdminNav.js";
import { PageWrapper } from "../../../components/PageWrapper.js";
import { RouteErrorFallback } from "../../../components/RouteErrorFallback.js";
import { requireAdmin } from "../../../lib/admin.js";
import { fetchFeatureFlags, toggleFeatureFlag } from "../../../lib/feature-flags.js";

export const Route = createFileRoute("/_app/admin/features")({
  errorComponent: RouteErrorFallback,
  beforeLoad: async ({ context }) => {
    if (!context.user?.is_admin) {
      throw redirect({ to: "/" });
    }
    const result = await requireAdmin();
    if (!result) {
      throw redirect({ to: "/" });
    }
  },
  component: FeaturesPage,
});

function FeaturesPage(): ReactNode {
  const queryClient = useQueryClient();

  const { data: flags = [], isLoading } = useQuery({
    queryKey: ["admin-feature-flags"],
    queryFn: () => fetchFeatureFlags(),
    staleTime: 0,
  });

  const toggleMutation = useMutation({
    mutationFn: (vars: { key: string; enabled: boolean }) =>
      toggleFeatureFlag({ data: vars }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-feature-flags"] });
    },
  });

  return (
    <PageWrapper title="Feature Flags">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-6">
        <AdminNav />

        <div className="flex flex-col gap-2">
          <h1 className="text-xl font-bold text-text-primary">Feature Flags</h1>
          <p className="text-sm text-text-secondary">
            Toggle features on or off for all users. Changes take effect immediately.
          </p>
        </div>

        {isLoading ? (
          <div className="text-sm text-text-muted">Loading…</div>
        ) : (
          <div className="flex flex-col gap-3">
            {flags.map((flag) => (
              <FeatureFlagCard
                key={flag.key}
                flag={flag}
                isPending={toggleMutation.isPending && toggleMutation.variables?.key === flag.key}
                onToggle={(enabled) =>
                  toggleMutation.mutate({ key: flag.key, enabled })
                }
              />
            ))}
          </div>
        )}
      </div>
    </PageWrapper>
  );
}

interface FeatureFlagCardProps {
  flag: FeatureFlag;
  isPending: boolean;
  onToggle: (enabled: boolean) => void;
}

function FeatureFlagCard({ flag, isPending, onToggle }: FeatureFlagCardProps): ReactNode {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl bg-surface p-4">
      <div className="flex flex-col gap-0.5">
        <span className="text-sm font-semibold text-text-primary">{flag.label}</span>
        <span className="text-xs text-text-secondary">{flag.description}</span>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={flag.enabled}
        aria-label={`Toggle ${flag.label}`}
        disabled={isPending}
        onClick={() => onToggle(!flag.enabled)}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-accent disabled:cursor-not-allowed disabled:opacity-50 ${
          flag.enabled ? "bg-green-accent" : "bg-surface-elevated"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${
            flag.enabled ? "translate-x-6" : "translate-x-1"
          }`}
        />
      </button>
    </div>
  );
}
```

### Step 2: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```

> **Note on Tailwind colors:** If `bg-green-accent` or `text-green-accent` is not a defined token in this project's Tailwind theme, check what color tokens are used in other admin toggle components. For example, `voice-bot.tsx` uses `bg-green-500` style classes. Use the matching token from the codebase — search for `bg-.*-accent` in other components to confirm available tokens, and substitute if needed.

### Step 3: Commit

```bash
git add packages/web/src/routes/_app/admin/features.tsx
git commit -m "feat(web): add /admin/features page with feature flag toggles"
```

---

## Task 8: Web — add Features tab to AdminNav

**Files:**
- Modify: `packages/web/src/components/AdminNav.tsx`

### Step 1: Add the import and link

In `packages/web/src/components/AdminNav.tsx`:

1. Add `ToggleLeft` to the lucide-react import:
```typescript
import { Ban, Flag, Mic, Settings2, ToggleLeft, Users } from "lucide-react";
```

2. Add the Features link after the Settings link (before Voice Bot):
```tsx
<Link to="/admin/features" className={linkClass("/admin/features")}>
  <span className="flex items-center gap-1.5">
    <ToggleLeft size={14} />
    Features
  </span>
</Link>
```

### Step 2: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```
Expected: no errors.

### Step 3: Commit

```bash
git add packages/web/src/components/AdminNav.tsx
git commit -m "feat(web): add Features tab to AdminNav"
```

---

## Task 9: Web — hide LuckySkipButton when feature is disabled

**Files:**
- Modify: `packages/web/src/routes/_app.tsx`

### Step 1: Locate the skip status query (around line 223)

The existing query:
```typescript
const { data: skipStatus } = useQuery({
  queryKey: ["skip-status"],
  queryFn: () => fetchSkipStatus(),
  staleTime: REALTIME_POLL_INTERVAL_MS,
});
```

No change needed here — `fetchSkipStatus()` now returns `feature_enabled` as part of `SkipStatus`.

### Step 2: Update `skipUsed` prop and add `featureEnabled` guard

Find the `NowPlayingBar` usage (around line 395):
```tsx
skipUsed={skipStatus?.used ?? false}
```

The `LuckySkipButton` is rendered inside `NowPlayingBar` unconditionally (unless skipUsed). We need to pass `feature_enabled` down. Two options; use the **simpler** one: add a `skipFeatureEnabled` prop to `NowPlayingBar`.

**In `_app.tsx` — add to `NowPlayingBar` props:**
```tsx
skipUsed={skipStatus?.used ?? false}
skipFeatureEnabled={skipStatus?.feature_enabled ?? true}
onSkip={(songId) => skipMutation.mutate(songId)}
isSkipPending={skipMutation.isPending}
```

**In `packages/web/src/components/NowPlayingBar.tsx`:**

1. Add `skipFeatureEnabled: boolean` to `NowPlayingBarProps` interface:
```typescript
skipFeatureEnabled: boolean;
```

2. Destructure it in the function signature alongside `skipUsed`:
```typescript
skipFeatureEnabled,
```

3. Find the `LuckySkipButton` render (around line 916):
```tsx
{song && (
  <LuckySkipButton
    songId={song.id}
    skipUsed={skipUsed}
    onSkip={onSkip}
    isPending={isSkipPending}
  />
)}
```

Wrap with the feature flag guard:
```tsx
{song && skipFeatureEnabled && (
  <LuckySkipButton
    songId={song.id}
    skipUsed={skipUsed}
    onSkip={onSkip}
    isPending={isSkipPending}
  />
)}
```

### Step 3: Fix the NowPlayingBar test

Open `packages/web/src/components/NowPlayingBar.test.tsx`. Find the mock props object (around line 80) and add `skipFeatureEnabled: true` to it.

### Step 4: Type-check, lint, and run web tests

```bash
pnpm -r typecheck && pnpm lint && pnpm test:web
```
Expected: all pass.

### Step 5: Commit

```bash
git add packages/web/src/routes/_app.tsx \
        packages/web/src/components/NowPlayingBar.tsx \
        packages/web/src/components/NowPlayingBar.test.tsx
git commit -m "feat(web): hide LuckySkipButton when lucky_skip feature flag is disabled"
```

---

## Task 10: Full integration verification

### Step 1: Run all tests

```bash
pnpm test
```
Expected: all test suites pass.

### Step 2: Full type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```
Expected: zero errors.

### Step 3: Manual smoke test (optional but recommended)

1. Start both servers: `pnpm dev`
2. Visit `https://127.0.0.1:3000/admin/features`
3. Confirm "Lucky Skip" card appears with toggle ON
4. Toggle it OFF — verify the Lucky Skip button disappears from NowPlayingBar
5. Toggle it ON — verify the button reappears
6. Restart the server — confirm the OFF state persisted

### Step 4: Final commit (if any fixups needed)

```bash
git add -p  # stage any fixups
git commit -m "fix(feature-flags): integration fixups"
```

---

## Summary of all files changed

| Action | File |
|--------|------|
| Modify | `packages/server/src/lib/db-schema.ts` |
| Create | `packages/server/src/lib/feature-flags.ts` |
| Create | `packages/server/src/lib/feature-flags.test.ts` |
| Create | `packages/server/src/routes/internal/admin-feature-flags.ts` |
| Create | `packages/server/src/routes/internal/admin-feature-flags.test.ts` |
| Modify | `packages/server/src/routes/internal/index.ts` |
| Modify | `packages/server/src/routes/internal/skips.ts` |
| Modify | `packages/shared/src/types.ts` |
| Create | `packages/web/src/lib/feature-flags.ts` |
| Create | `packages/web/src/routes/_app/admin/features.tsx` |
| Modify | `packages/web/src/components/AdminNav.tsx` |
| Modify | `packages/web/src/routes/_app.tsx` |
| Modify | `packages/web/src/components/NowPlayingBar.tsx` |
| Modify | `packages/web/src/components/NowPlayingBar.test.tsx` |
