# Flag Threshold Setting Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Make `FLAG_THRESHOLD` configurable via `.env` (startup default) and via the admin settings UI (runtime override), mirroring the `daily_song_limit` pattern exactly.

**Architecture:** Add `FLAG_THRESHOLD_ENV` to server config, a `getFlagThreshold()` helper in `slack-notify.ts` that follows the priority chain (DB → env var → constant), extend `AppSettings` in shared types, update the settings API routes, and add a new UI card to the admin settings page with its own independent mutation.

**Tech Stack:** TypeScript, Hono (server routes), bun:sqlite (`app_state` key-value store), TanStack Query + React (admin UI), Zod (validation schemas)

---

## Task 1: Extend `AppSettings` type and update `.env.example`

**Files:**
- Modify: `packages/shared/src/types.ts`
- Modify: `.env.example`

**Step 1: Add `flag_threshold` to `AppSettings`**

In `packages/shared/src/types.ts`, find the `AppSettings` interface (line 455) and extend it:

```typescript
export interface AppSettings {
  daily_song_limit: number;
  flag_threshold: number;
}
```

**Step 2: Add env var comment to `.env.example`**

Append a new flagging section at the end of `.env.example`:

```env
# ── Flagging ────────────────────────────────────────────────
# Number of flags needed to suspend a song (default: 5)
# FLAG_THRESHOLD=5
```

**Step 3: Type-check**

```bash
pnpm -r typecheck
```

Expected: Errors will appear in server and web packages because `AppSettings` now requires `flag_threshold` — this is expected and will be fixed in subsequent tasks.

**Step 4: Commit**

```bash
git add packages/shared/src/types.ts .env.example
git commit -m "feat: add flag_threshold to AppSettings type and .env.example"
```

---

## Task 2: Add `FLAG_THRESHOLD_ENV` to server config

**Files:**
- Modify: `packages/server/src/lib/config.ts`

**Step 1: Add env var reader**

In `packages/server/src/lib/config.ts`, append at the end of the file:

```typescript
// Raw env value; 0 means "not set — fall back to DB or constant default"
export const FLAG_THRESHOLD_ENV: number = (() => {
  const raw = process.env.FLAG_THRESHOLD;
  if (!raw) return 0;
  const n = Number.parseInt(raw, 10);
  return Number.isNaN(n) || n < 1 ? 0 : n;
})();
```

**Step 2: Type-check**

```bash
pnpm --filter @music-player/server typecheck
```

Expected: No new errors from this file.

**Step 3: Commit**

```bash
git add packages/server/src/lib/config.ts
git commit -m "feat: read FLAG_THRESHOLD env var in server config"
```

---

## Task 3: Add `getFlagThreshold()` helper

**Files:**
- Modify: `packages/server/src/lib/slack-notify.ts`

**Step 1: Write the failing test**

There is no dedicated test file for `slack-notify.ts` helpers, and the existing flag suspension integration test (`integration.flag-suspension.test.ts`) already covers the default behaviour. We verify the helper exists and returns the right default by checking it passes the existing tests. Skip to Step 3.

**Step 2: Update imports in `slack-notify.ts`**

Current import line 1:
```typescript
import { DAILY_SONG_LIMIT } from "@music-player/shared";
```

Change to:
```typescript
import { DAILY_SONG_LIMIT, FLAG_THRESHOLD } from "@music-player/shared";
import { FLAG_THRESHOLD_ENV, SLACK_BOT_TOKEN, SLACK_MUSIC_CHANNEL_ID } from "./config.js";
```

> Note: `SLACK_BOT_TOKEN` and `SLACK_MUSIC_CHANNEL_ID` are already imported from `./config.js` — just add `FLAG_THRESHOLD_ENV` to that existing import.

**Step 3: Add `getFlagThreshold()` after `getDailySongLimit()`**

After the `getDailySongLimit()` function (line 21), add:

```typescript
export function getFlagThreshold(): number {
  const raw = getAppState("flag_threshold");
  if (raw !== null) {
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isNaN(parsed) && parsed >= 1) return parsed;
  }
  // Fall back to env var, then shared constant
  return FLAG_THRESHOLD_ENV > 0 ? FLAG_THRESHOLD_ENV : FLAG_THRESHOLD;
}
```

Priority chain: `app_state` DB value → `FLAG_THRESHOLD` env var → `FLAG_THRESHOLD` constant (5).

**Step 4: Run existing flag suspension tests**

```bash
pnpm test:server
```

Expected: All tests pass. The `getFlagThreshold()` default returns `5` (same as the old constant), so suspension behaviour is unchanged.

**Step 5: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors from this file.

**Step 6: Commit**

```bash
git add packages/server/src/lib/slack-notify.ts
git commit -m "feat: add getFlagThreshold() helper with env/DB override support"
```

---

## Task 4: Use `getFlagThreshold()` in the flag route

**Files:**
- Modify: `packages/server/src/routes/internal/songs.ts`

**Step 1: Find the current usage**

In `packages/server/src/routes/internal/songs.ts`, the import and usage look like:

```typescript
// line ~9
import {
  FLAG_THRESHOLD,
  // ... other constants
} from "@music-player/shared";

// line ~182
if (flagCount >= FLAG_THRESHOLD && song.status === "active") {
```

**Step 2: Replace static import with dynamic helper**

Add `getFlagThreshold` to the `slack-notify.js` import (find existing import from that file and add to it, or add a new import line):

```typescript
import { getFlagThreshold, /* existing imports */ } from "../../lib/slack-notify.js";
```

Remove `FLAG_THRESHOLD` from the `@music-player/shared` import. If other constants from that import are still used, keep those.

**Step 3: Replace the static reference**

```typescript
// Before:
if (flagCount >= FLAG_THRESHOLD && song.status === "active") {

// After:
if (flagCount >= getFlagThreshold() && song.status === "active") {
```

**Step 4: Run flag suspension tests**

```bash
pnpm test:server
```

Expected: All tests still pass — `getFlagThreshold()` returns `5` by default, same behaviour as before.

**Step 5: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors.

**Step 6: Commit**

```bash
git add packages/server/src/routes/internal/songs.ts
git commit -m "feat: use getFlagThreshold() in flag route instead of static constant"
```

---

## Task 5: Extend admin settings API routes

**Files:**
- Modify: `packages/server/src/routes/internal/admin-users.ts`

**Step 1: Write the failing test**

There is no dedicated test for the settings endpoint in the current test suite. Add a quick integration test to `packages/server/src/routes/integration.flag-suspension.test.ts` — or better, check what the settings endpoint returns after this change. We verify via manual curl after implementation (see Step 5). No new test file needed.

**Step 2: Update the imports**

In `packages/server/src/routes/internal/admin-users.ts`, line 8:

```typescript
// Before:
import { getDailySongLimit, setAppState } from "../../lib/slack-notify.js";

// After:
import { getDailySongLimit, getFlagThreshold, setAppState } from "../../lib/slack-notify.js";
```

**Step 3: Update `updateSettingsSchema`**

```typescript
// Before (line 78):
const updateSettingsSchema = z.object({
  daily_song_limit: z.number().int().min(0).max(100),
});

// After:
const updateSettingsSchema = z.object({
  daily_song_limit: z.number().int().min(0).max(100),
  flag_threshold: z.number().int().min(1).max(50),
});
```

**Step 4: Update `GET /admin/settings` handler**

```typescript
// Before (line 82):
app.post("/settings", (c) => {
  const result: AppSettings = {
    daily_song_limit: getDailySongLimit(),
  };
  return c.json({ success: true, data: result });
});

// After:
app.post("/settings", (c) => {
  const result: AppSettings = {
    daily_song_limit: getDailySongLimit(),
    flag_threshold: getFlagThreshold(),
  };
  return c.json({ success: true, data: result });
});
```

**Step 5: Update `POST /admin/settings/update` handler**

```typescript
// Before (line 89):
app.post("/settings/update", async (c): Promise<Response> => {
  const [body, err] = await validate(updateSettingsSchema, c);
  if (err !== null) return err;
  setAppState("daily_song_limit", String(body.daily_song_limit));
  const result: AppSettings = { daily_song_limit: body.daily_song_limit };
  return c.json({ success: true, data: result });
});

// After:
app.post("/settings/update", async (c): Promise<Response> => {
  const [body, err] = await validate(updateSettingsSchema, c);
  if (err !== null) return err;
  setAppState("daily_song_limit", String(body.daily_song_limit));
  setAppState("flag_threshold", String(body.flag_threshold));
  const result: AppSettings = {
    daily_song_limit: body.daily_song_limit,
    flag_threshold: body.flag_threshold,
  };
  return c.json({ success: true, data: result });
});
```

**Step 6: Run all server tests**

```bash
pnpm test:server
```

Expected: All tests pass.

**Step 7: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors.

**Step 8: Commit**

```bash
git add packages/server/src/routes/internal/admin-users.ts
git commit -m "feat: add flag_threshold to admin settings API routes"
```

---

## Task 6: Update web server function schema

**Files:**
- Modify: `packages/web/src/lib/admin.ts`

**Step 1: Update `updateSettingsSchema` in admin.ts**

In `packages/web/src/lib/admin.ts`, find the `updateSettingsSchema` (line 243):

```typescript
// Before:
const updateSettingsSchema = z.object({
  daily_song_limit: z.number().int().min(0).max(100),
});

// After:
const updateSettingsSchema = z.object({
  daily_song_limit: z.number().int().min(0).max(100),
  flag_threshold: z.number().int().min(1).max(50),
});
```

The `updateSettings` server function handler already uses `...data` spread, so it will automatically forward `flag_threshold` to the server without further changes.

**Step 2: Type-check**

```bash
pnpm -r typecheck
```

Expected: No errors — `AppSettings` now has `flag_threshold`, and the schema matches.

**Step 3: Lint**

```bash
pnpm lint
```

Expected: No errors.

**Step 4: Commit**

```bash
git add packages/web/src/lib/admin.ts
git commit -m "feat: add flag_threshold to web updateSettings schema"
```

---

## Task 7: Add Flag Threshold UI card to admin settings page

**Files:**
- Modify: `packages/web/src/routes/_app/admin/settings.tsx`

**Step 1: Add state for threshold input**

In `SettingsPage()`, after the existing `limitInput` state (line 76), add:

```typescript
const [thresholdInput, setThresholdInput] = useState<string>("");
```

**Step 2: Add useEffect to initialise threshold input**

After the existing `useEffect` for `limitInput` (lines 78–82), add:

```typescript
useEffect(() => {
  if (settings !== undefined && thresholdInput === "") {
    setThresholdInput(String(settings.flag_threshold));
  }
}, [settings, thresholdInput]);
```

**Step 3: Add separate mutation for flag threshold**

After the existing `mutation` declaration (lines 69–74), add:

```typescript
const flagMutation = useMutation({
  mutationFn: (data: { daily_song_limit: number; flag_threshold: number }) =>
    updateSettings({ data }),
  onSuccess: (updated) => {
    queryClient.setQueryData(["admin", "settings"], updated);
  },
});
```

**Step 4: Add separate submit handler for flag threshold card**

After `handleSubmit` (lines 84–89), add:

```typescript
function handleFlagThresholdSubmit(e: FormEvent): void {
  e.preventDefault();
  const thresholdValue = Number.parseInt(thresholdInput, 10);
  const limitValue = settings?.daily_song_limit ?? 5;
  if (Number.isNaN(thresholdValue) || thresholdValue < 1 || thresholdValue > 50) return;
  flagMutation.mutate({ daily_song_limit: limitValue, flag_threshold: thresholdValue });
}
```

> The settings update endpoint saves both fields together, so we pass the current `daily_song_limit` unchanged when only updating the threshold.

**Step 5: Add Flag Threshold card in the JSX**

Insert the new card after the closing `</div>` of the Daily Song Limit card (after line 136), before `{/* YouTube Cookies */}`:

```tsx
{/* Flag Threshold */}
<div className="rounded-xl bg-surface p-4 flex flex-col gap-4">
  <div className="flex flex-col gap-1">
    <span className="text-sm font-semibold text-text-primary">Flag Threshold</span>
    <span className="text-xs text-text-muted">
      Number of flags required to suspend a song from the queue. Min 1, max 50.
    </span>
  </div>
  <form onSubmit={handleFlagThresholdSubmit} className="flex items-center gap-3">
    <input
      type="number"
      min={1}
      max={50}
      value={thresholdInput}
      onChange={(e) => setThresholdInput(e.target.value === "" ? "1" : e.target.value)}
      className="w-24 rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-1 focus:ring-green-accent [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      placeholder={String(settings?.flag_threshold ?? 5)}
    />
    <button
      type="submit"
      disabled={
        flagMutation.isPending ||
        thresholdInput === "" ||
        Number.parseInt(thresholdInput, 10) === settings?.flag_threshold
      }
      className="rounded-lg bg-green-accent px-4 py-2 text-xs font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-40 flex items-center gap-1.5"
    >
      {flagMutation.isPending ? <Spinner /> : "Save"}
    </button>
    {flagMutation.isSuccess && <span className="text-xs text-green-accent">Saved</span>}
  </form>
  <p className="text-xs text-text-muted">
    Current threshold:{" "}
    <span className="font-semibold text-text-primary">
      {settings === undefined ? "Loading..." : settings.flag_threshold}
    </span>
  </p>
</div>
```

**Step 6: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors.

**Step 7: Commit**

```bash
git add packages/web/src/routes/_app/admin/settings.tsx
git commit -m "feat: add Flag Threshold settings card to admin settings page"
```

---

## Task 8: Final verification

**Step 1: Run all tests**

```bash
pnpm test:server
```

Expected: All tests pass, including `integration.flag-suspension.test.ts` — default behaviour (5 flags) is unchanged.

**Step 2: Full type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: Zero errors, zero warnings.

**Step 3: Verify success criteria**

Checklist:
- [ ] `FLAG_THRESHOLD=3` in `.env` → songs suspended after 3 flags (no DB override)
- [ ] Admin can change threshold at runtime via settings UI; takes effect immediately
- [ ] `GET /admin/settings` returns `{ daily_song_limit, flag_threshold }`
- [ ] Settings page shows both cards; each saves independently
- [ ] TypeScript and lint clean

**Step 4: Final commit if anything was missed**

```bash
git add -p
git commit -m "chore: final cleanup for flag threshold setting feature"
```
