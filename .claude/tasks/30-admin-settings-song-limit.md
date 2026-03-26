# Task 30: Admin Settings — Dynamic Song Limit

## Goal

Add a `/admin/settings` page where admins can configure the daily song limit for normal users. The limit is stored in `app_state` and read at runtime instead of using the hard-coded `DAILY_SONG_LIMIT` constant. Admins are always unlimited (limit = 0).

## Confirmed Decisions

- Feature 1 (broadcast controls) is already correctly hidden — no changes needed.
- 0 = unlimited.
- Limit applies to normal users only; admins always bypass.
- New `/admin/settings` page with its own tab in `AdminNav`.

---

## Implementation Steps

### Step 1 — Shared: Add `AppSettings` type

**File**: `packages/shared/src/types.ts`

Add at the bottom:

```ts
export interface AppSettings {
  daily_song_limit: number;
}
```

Export from `packages/shared/src/index.ts` (check if types are re-exported there or if direct imports are used).

---

### Step 2 — Server: Add `getDailySongLimit()` helper

**File**: `packages/server/src/lib/slack-notify.ts`

Add a typed helper that reads the dynamic limit from `app_state`, falling back to the shared constant:

```ts
import { DAILY_SONG_LIMIT } from "@music-player/shared";

export function getDailySongLimit(): number {
  const raw = getAppState("daily_song_limit");
  if (raw === null) return DAILY_SONG_LIMIT;
  const parsed = Number.parseInt(raw, 10);
  return Number.isNaN(parsed) || parsed < 0 ? DAILY_SONG_LIMIT : parsed;
}
```

---

### Step 3 — Server: Update `addSongCore()` to use dynamic limit

**File**: `packages/server/src/lib/add-song.ts`

- Import `getDailySongLimit` from `./slack-notify.js`
- Remove `DAILY_SONG_LIMIT` import from shared (no longer needed in this file)
- Replace the static limit check:

```ts
// Before
if (!isPrivilegedUser && countRow.count >= DAILY_SONG_LIMIT) {

// After
const dailyLimit = getDailySongLimit();
if (!isPrivilegedUser && dailyLimit > 0 && countRow.count >= dailyLimit) {
```

Note: `dailyLimit === 0` means unlimited, so the `dailyLimit > 0` guard is required.

---

### Step 4 — Server: Update `today-count` endpoint

**File**: `packages/server/src/routes/internal.ts` (around line 1130–1141)

```ts
// Before
const result: TodayCount = { count: row.count, limit: user.is_admin ? 0 : DAILY_SONG_LIMIT };

// After
import { getDailySongLimit } from "../lib/slack-notify.js";
// ...
const result: TodayCount = { count: row.count, limit: user.is_admin ? 0 : getDailySongLimit() };
```

---

### Step 5 — Server: Update `dashboard` stats endpoint

**File**: `packages/server/src/routes/internal.ts` (around line 1881)

```ts
// Before
user_song_limit: user.is_admin ? 0 : DAILY_SONG_LIMIT,

// After
user_song_limit: user.is_admin ? 0 : getDailySongLimit(),
```

After both updates in internal.ts, the `DAILY_SONG_LIMIT` import from shared in that file can be removed if it's no longer used elsewhere in the file (check first).

---

### Step 6 — Server: Add admin settings routes

**File**: `packages/server/src/routes/internal.ts`

Add two new admin-authenticated endpoints near the other admin routes:

```ts
// GET /admin/settings — returns current settings
app.use("/admin/settings", adminMiddleware);
app.get("/admin/settings", (c) => {
  const result: AppSettings = {
    daily_song_limit: getDailySongLimit(),
  };
  return c.json({ success: true, data: result });
});

// POST /admin/settings — updates settings
const updateSettingsSchema = z.object({
  daily_song_limit: z.number().int().min(0).max(100),
});

app.use("/admin/settings/update", adminMiddleware);
app.post("/admin/settings/update", async (c) => {
  const [err, body] = await validate(updateSettingsSchema, c);
  if (err) return err;
  setAppState("daily_song_limit", String(body.daily_song_limit));
  const result: AppSettings = { daily_song_limit: body.daily_song_limit };
  return c.json({ success: true, data: result });
});
```

`adminMiddleware` already exists for the other `/admin/*` routes — verify the exact middleware name by checking how `/admin/users/list` is secured.

---

### Step 7 — Web: Add server functions in `lib/admin.ts`

**File**: `packages/web/src/lib/admin.ts`

Add at the bottom:

```ts
import type { AppSettings } from "@music-player/shared";

/**
 * Fetch current app settings (admin only).
 */
export const fetchSettings = createServerFn().handler(async (): Promise<AppSettings> => {
  const sessionId = getCookie("session_id");
  if (!sessionId) throw new Error("Not authenticated");
  return forwardToServer<AppSettings>("/admin/settings", { session_id: sessionId });
});

const updateSettingsSchema = z.object({
  daily_song_limit: z.number().int().min(0).max(100),
});

/**
 * Update app settings (admin only).
 */
export const updateSettings = createServerFn({ method: "POST" })
  .inputValidator(updateSettingsSchema)
  .handler(async ({ data }): Promise<AppSettings> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<AppSettings>("/admin/settings/update", {
      session_id: sessionId,
      ...data,
    });
  });
```

Note: `forwardToServer` for GET routes — check if the helper supports GET or only POST. If it's POST-only, the GET settings endpoint should also be POST (consistent with how `/admin/users/list` is a POST).

---

### Step 8 — Web: Add Settings nav tab to `AdminNav`

**File**: `packages/web/src/components/AdminNav.tsx`

Add a "Settings" link after "Flagged":

```tsx
<Link to="/admin/settings" className={linkClass("/admin/settings")}>
  Settings
</Link>
```

---

### Step 9 — Web: Create `/admin/settings` page

**File**: `packages/web/src/routes/_app/admin/settings.tsx` (new file)

Pattern mirrors `blacklist.tsx` / `users.tsx`:

```tsx
import type { AppSettings } from "@music-player/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { Settings } from "lucide-react";
import type { FormEvent, ReactNode } from "react";
import { useState } from "react";
import { AdminNav } from "../../../components/AdminNav.js";
import { fetchSettings, requireAdmin, updateSettings } from "../../../lib/admin.js";

export const Route = createFileRoute("/_app/admin/settings")({
  beforeLoad: async ({ context }) => {
    if (!context.user?.is_admin) throw redirect({ to: "/" });
    const result = await requireAdmin();
    if (!result) throw redirect({ to: "/" });
  },
  component: SettingsPage,
});

function SettingsPage(): ReactNode {
  const queryClient = useQueryClient();
  const { data: settings } = useQuery({
    queryKey: ["admin", "settings"],
    queryFn: () => fetchSettings(),
  });

  const mutation = useMutation({
    mutationFn: updateSettings,
    onSuccess: (updated) => {
      queryClient.setQueryData(["admin", "settings"], updated);
    },
  });

  const [limitInput, setLimitInput] = useState<string>("");

  // Sync input to fetched value once loaded
  // Use useEffect to set initial value from settings

  function handleSubmit(e: FormEvent): void {
    e.preventDefault();
    const value = Number.parseInt(limitInput, 10);
    if (Number.isNaN(value) || value < 0 || value > 100) return;
    mutation.mutate({ daily_song_limit: value });
  }

  return (
    <div className="flex flex-col gap-6 p-4">
      <AdminNav />
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <Settings size={16} className="text-text-secondary" />
          <h1 className="text-base font-semibold text-text-primary">App Settings</h1>
        </div>

        {/* Daily Song Limit Card */}
        <div className="rounded-xl bg-surface p-4 flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <span className="text-sm font-semibold text-text-primary">Daily Song Limit</span>
            <span className="text-xs text-text-muted">
              Maximum songs a normal user can add per day. Set to 0 for unlimited.
            </span>
          </div>
          <form onSubmit={handleSubmit} className="flex items-center gap-3">
            <input
              type="number"
              min={0}
              max={100}
              value={limitInput}
              onChange={(e) => setLimitInput(e.target.value)}
              className="w-24 rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-1 focus:ring-green-accent"
              placeholder={String(settings?.daily_song_limit ?? 5)}
            />
            <button
              type="submit"
              disabled={mutation.isPending}
              className="rounded-lg bg-green-accent px-4 py-2 text-xs font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              {mutation.isPending ? "Saving..." : "Save"}
            </button>
            {mutation.isSuccess && (
              <span className="text-xs text-green-accent">Saved</span>
            )}
          </form>
          <p className="text-xs text-text-muted">
            Current limit:{" "}
            <span className="font-semibold text-text-primary">
              {settings?.daily_song_limit === 0 ? "Unlimited" : (settings?.daily_song_limit ?? "—")}
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}
```

Use `useEffect` to sync `limitInput` from fetched settings on first load.

---

### Step 10 — Web: Register new route in TanStack Router

TanStack Router auto-generates `routeTree.gen.ts` — **do not edit it**. The new file at `routes/_app/admin/settings.tsx` will be picked up automatically on next dev server start or build. No manual registration needed.

---

## Files to Create

| File | Action |
|---|---|
| `packages/web/src/routes/_app/admin/settings.tsx` | Create new |

## Files to Modify

| File | Change |
|---|---|
| `packages/shared/src/types.ts` | Add `AppSettings` interface |
| `packages/server/src/lib/slack-notify.ts` | Add `getDailySongLimit()` helper |
| `packages/server/src/lib/add-song.ts` | Use `getDailySongLimit()` instead of `DAILY_SONG_LIMIT` |
| `packages/server/src/routes/internal.ts` | Update `today-count`, `dashboard`, add settings routes |
| `packages/web/src/lib/admin.ts` | Add `fetchSettings`, `updateSettings` server functions |
| `packages/web/src/components/AdminNav.tsx` | Add "Settings" tab |

## Verification

- [ ] `pnpm -r typecheck` passes
- [ ] `pnpm lint` passes
- [ ] Admin can visit `/admin/settings` and change the limit
- [ ] Normal user is blocked from adding songs when count >= limit
- [ ] Setting limit to 0 allows unlimited adds for normal users
- [ ] Admin is always unlimited regardless of setting
- [ ] `today-count` endpoint returns the dynamic limit
- [ ] Dashboard stats reflect the dynamic limit
