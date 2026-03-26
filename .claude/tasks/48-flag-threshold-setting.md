# Task 48 — Configurable Flag Threshold Setting

## Goal

Make `FLAG_THRESHOLD` configurable via `.env` (startup default) and via the admin settings UI (runtime override), mirroring the existing `daily_song_limit` pattern exactly.

## Background

Currently `FLAG_THRESHOLD = 5` is a hardcoded constant in `packages/shared/src/constants.ts`. It controls how many flags cause a song to be suspended from the queue. Admins have no way to change it without a code deploy. This task adds:

1. `FLAG_THRESHOLD` env var in `.env` / `.env.example` as the startup default
2. Admin settings UI card (identical pattern to Daily Song Limit) to change it at runtime, stored in `app_state` table

## Affected Files

| File | Change |
|------|--------|
| `.env.example` | Add `# FLAG_THRESHOLD=5` (optional, commented) |
| `packages/shared/src/types.ts` | Add `flag_threshold: number` to `AppSettings` |
| `packages/server/src/lib/config.ts` | Export `FLAG_THRESHOLD_ENV` read from `process.env.FLAG_THRESHOLD` |
| `packages/server/src/lib/slack-notify.ts` | Add `getFlagThreshold()` helper |
| `packages/server/src/routes/internal/songs.ts` | Replace static `FLAG_THRESHOLD` import with `getFlagThreshold()` call |
| `packages/server/src/routes/internal/admin-users.ts` | Add `flag_threshold` to `GET /admin/settings` and `POST /admin/settings/update` |
| `packages/web/src/lib/admin.ts` | Add `flag_threshold` to `updateSettingsSchema` |
| `packages/web/src/routes/_app/admin/settings.tsx` | Add Flag Threshold UI card (same pattern as Daily Song Limit) |

## Implementation Steps

### 1. `.env.example`

Add an optional commented entry after the existing audio streaming section:

```env
# ── Flagging ────────────────────────────────────────────────
# Number of flags needed to suspend a song (default: 5)
# FLAG_THRESHOLD=5
```

### 2. `packages/shared/src/types.ts`

Extend `AppSettings`:

```ts
export interface AppSettings {
  daily_song_limit: number;
  flag_threshold: number;
}
```

### 3. `packages/server/src/lib/config.ts`

Add env var reader (optional, with fallback to `0` meaning "use DB / constant default"):

```ts
// Raw env value; 0 means "not set — fall back to DB or constant default"
export const FLAG_THRESHOLD_ENV: number = (() => {
  const raw = process.env.FLAG_THRESHOLD;
  if (!raw) return 0;
  const n = Number.parseInt(raw, 10);
  return Number.isNaN(n) || n < 1 ? 0 : n;
})();
```

### 4. `packages/server/src/lib/slack-notify.ts`

Import `FLAG_THRESHOLD` constant and `FLAG_THRESHOLD_ENV` config, add `getFlagThreshold()`:

```ts
import { DAILY_SONG_LIMIT, FLAG_THRESHOLD } from "@music-player/shared";
import { FLAG_THRESHOLD_ENV, SLACK_BOT_TOKEN, SLACK_MUSIC_CHANNEL_ID } from "./config.js";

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

Priority: `app_state` DB → `FLAG_THRESHOLD` env var → `FLAG_THRESHOLD` constant (5).

### 5. `packages/server/src/routes/internal/songs.ts`

Replace the static import + usage:

```ts
// Before:
import { FLAG_THRESHOLD, ... } from "@music-player/shared";
// ...
if (flagCount >= FLAG_THRESHOLD && song.status === "active") {

// After:
import { getFlagThreshold } from "../../lib/slack-notify.js";
// ...
if (flagCount >= getFlagThreshold() && song.status === "active") {
```

Remove `FLAG_THRESHOLD` from the shared import if it's no longer used there.

### 6. `packages/server/src/routes/internal/admin-users.ts`

Update schema and both settings routes:

```ts
// Schema:
const updateSettingsSchema = z.object({
  daily_song_limit: z.number().int().min(0).max(100),
  flag_threshold: z.number().int().min(1).max(50),
});

// GET /admin/settings:
app.post("/settings", (c) => {
  const result: AppSettings = {
    daily_song_limit: getDailySongLimit(),
    flag_threshold: getFlagThreshold(),
  };
  return c.json({ success: true, data: result });
});

// POST /admin/settings/update:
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

Also add `getFlagThreshold` to the import from `../../lib/slack-notify.js`.

### 7. `packages/web/src/lib/admin.ts`

Update the client-side schema:

```ts
const updateSettingsSchema = z.object({
  daily_song_limit: z.number().int().min(0).max(100),
  flag_threshold: z.number().int().min(1).max(50),
});
```

### 8. `packages/web/src/routes/_app/admin/settings.tsx`

Add a second state variable and a second UI card. Keep the mutation unified (one `updateSettings` call saves both fields at once).

Add state:
```ts
const [thresholdInput, setThresholdInput] = useState<string>("");

useEffect(() => {
  if (settings !== undefined && thresholdInput === "") {
    setThresholdInput(String(settings.flag_threshold));
  }
}, [settings, thresholdInput]);
```

Update `handleSubmit` to include both fields:
```ts
function handleSubmit(e: FormEvent): void {
  e.preventDefault();
  const limitValue = Number.parseInt(limitInput, 10);
  const thresholdValue = Number.parseInt(thresholdInput, 10);
  if (Number.isNaN(limitValue) || limitValue < 0 || limitValue > 100) return;
  if (Number.isNaN(thresholdValue) || thresholdValue < 1 || thresholdValue > 50) return;
  mutation.mutate({ daily_song_limit: limitValue, flag_threshold: thresholdValue });
}
```

Add Flag Threshold card JSX (after the Daily Song Limit card, before YouTube Cookies):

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
    <button type="submit" ...>Save</button>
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

> **Note:** Use a **separate mutation** for flag threshold (`flagMutation`) so the "Saved" feedback is independent from the daily song limit mutation. Each card manages its own submit handler and mutation.

## Validation Rules

- `flag_threshold`: `int`, min `1`, max `50` (server + client schema)
- `daily_song_limit`: unchanged — `int`, min `0`, max `100`
- Env var `FLAG_THRESHOLD` is optional; invalid/missing values fall back gracefully

## Tests to Update

- `packages/server/src/routes/integration.flag-suspension.test.ts` — currently uses `FLAG_THRESHOLD` constant directly. Tests should remain valid since `getFlagThreshold()` returns the same default (5) when no env var or DB override is set.
- No new test file needed unless a specific test for the settings route is desired.

## Success Criteria

- [ ] `FLAG_THRESHOLD=3` in `.env` causes songs to suspend after 3 flags (without any DB override)
- [ ] Admin can change threshold at runtime via settings UI; new value takes effect immediately for subsequent flags
- [ ] Removing DB override restores to env var default (or constant 5 if env var not set)
- [ ] `GET /admin/settings` returns `{ daily_song_limit, flag_threshold }`
- [ ] Settings page shows both cards; each saves independently
- [ ] TypeScript/lint passes (`pnpm -r typecheck && pnpm -r lint`)
