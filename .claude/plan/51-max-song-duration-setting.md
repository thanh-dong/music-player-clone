# Max Song Duration Setting — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Add a configurable max song duration setting (stored in seconds, displayed in minutes) that admins can set on the settings page; songs exceeding the limit are rejected at preview time (warning + disabled Add button) and server-side at submission.

**Architecture:** New `max_song_duration` key in the existing `app_state` key-value table, a new `getMaxSongDuration()` helper in `slack-notify.ts`, enforced in `addSongCore()` after metadata fetch. `SongPreview` type gains `duration_seconds` so the frontend can compare against the setting fetched alongside the queue. The admin settings page adds a third card following the exact existing pattern.

**Tech Stack:** TypeScript, Hono, bun:sqlite, React 19, TanStack Query, Tailwind v4, Zod, bun:test

---

## Task 1: Add shared constant and extend `AppSettings` type

**Files:**
- Modify: `packages/shared/src/constants.ts`
- Modify: `packages/shared/src/types.ts`

**Step 1: Add constant**

In `packages/shared/src/constants.ts`, add after `DAILY_SONG_LIMIT`:

```typescript
/** Default max song duration in seconds. 0 = unlimited. */
export const MAX_SONG_DURATION = 0;
```

**Step 2: Extend `AppSettings`**

In `packages/shared/src/types.ts`, update the `AppSettings` interface:

```typescript
export interface AppSettings {
  daily_song_limit: number;
  flag_threshold: number;
  max_song_duration: number; // seconds, 0 = unlimited
}
```

**Step 3: Add `duration_seconds` to `SongPreview`**

In `packages/shared/src/types.ts`, update `SongPreview`:

```typescript
export interface SongPreview {
  youtube_id: string;
  title: string;
  thumbnail_url: string;
  embeddable: boolean | null;
  duration_seconds: number | null;
}
```

**Step 4: Type-check**

Run: `pnpm -r typecheck`
Expected: errors in server and web (since `AppSettings` and `SongPreview` now have new fields). That's expected — we'll fix them in the next tasks.

**Step 5: Commit**

```bash
git add packages/shared/src/constants.ts packages/shared/src/types.ts
git commit -m "feat: add MAX_SONG_DURATION constant, extend AppSettings and SongPreview types"
```

---

## Task 2: Add `getMaxSongDuration()` helper and enforce in `addSongCore`

**Files:**
- Modify: `packages/server/src/lib/slack-notify.ts`
- Modify: `packages/server/src/lib/add-song.ts`
- Create: `packages/server/src/lib/add-song-duration.test.ts`

### Step 1: Write the failing tests

Create `packages/server/src/lib/add-song-duration.test.ts`:

```typescript
import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { addSongCore } from "./add-song.js";
import db from "./db.js";
import { setAppState } from "./slack-notify.js";
import { todayHCM } from "./time.js";

const SLACK_ID = "U_DURATION_TEST";
const ADMIN_SLACK_ID_TEST = "U_DURATION_ADMIN";
const TODAY = todayHCM();

function seedUser(slackId: string, isAdmin = false) {
  db.prepare(
    "INSERT OR IGNORE INTO users (slack_id, display_name, avatar_url, is_admin) VALUES (?1, ?2, ?3, ?4)",
  ).run(slackId, "Test User", null, isAdmin ? 1 : 0);
}

function cleanUp(slackId: string) {
  db.prepare("DELETE FROM point_events WHERE user_id = ?1").run(slackId);
  db.prepare("DELETE FROM achievements WHERE user_id = ?1").run(slackId);
  db.prepare("DELETE FROM votes WHERE user_id = ?1").run(slackId);
  db.prepare("DELETE FROM songs WHERE added_by = ?1").run(slackId);
  db.prepare("DELETE FROM users WHERE slack_id = ?1").run(slackId);
}

// Mock fetchVideoMetadata to return controlled duration values
const mockFetchVideoMetadata = mock(async (_id: string) => ({
  title: "Test Song",
  thumbnail_url: "https://img.youtube.com/vi/abc123/hqdefault.jpg",
  embeddable: true,
  tags: [],
  duration_seconds: 240, // 4 minutes by default
}));

mock.module("./youtube.js", () => ({
  fetchVideoMetadata: mockFetchVideoMetadata,
}));

describe("addSongCore — max duration enforcement", () => {
  beforeEach(() => {
    seedUser(SLACK_ID);
    seedUser(ADMIN_SLACK_ID_TEST, true);
    // Reset to unlimited
    setAppState("max_song_duration", "0");
  });

  afterEach(() => {
    cleanUp(SLACK_ID);
    cleanUp(ADMIN_SLACK_ID_TEST);
    db.prepare("DELETE FROM songs WHERE date = ?1").run(TODAY);
  });

  it("allows song when limit is 0 (unlimited)", async () => {
    setAppState("max_song_duration", "0");
    mockFetchVideoMetadata.mockResolvedValueOnce({
      title: "Long Song",
      thumbnail_url: "https://img.youtube.com/vi/abc123/hqdefault.jpg",
      embeddable: true,
      tags: [],
      duration_seconds: 3600, // 60 min
    });
    const result = await addSongCore(SLACK_ID, {
      youtube_url: "https://www.youtube.com/watch?v=abc123abc12",
    });
    expect(result.success).toBe(true);
  });

  it("allows song when duration is under the limit", async () => {
    setAppState("max_song_duration", "600"); // 10 min limit
    mockFetchVideoMetadata.mockResolvedValueOnce({
      title: "Short Song",
      thumbnail_url: "https://img.youtube.com/vi/abc123/hqdefault.jpg",
      embeddable: true,
      tags: [],
      duration_seconds: 180, // 3 min
    });
    const result = await addSongCore(SLACK_ID, {
      youtube_url: "https://www.youtube.com/watch?v=abc123abc12",
    });
    expect(result.success).toBe(true);
  });

  it("rejects song when duration exceeds the limit", async () => {
    setAppState("max_song_duration", "300"); // 5 min limit
    mockFetchVideoMetadata.mockResolvedValueOnce({
      title: "Too Long Song",
      thumbnail_url: "https://img.youtube.com/vi/abc123/hqdefault.jpg",
      embeddable: true,
      tags: [],
      duration_seconds: 600, // 10 min
    });
    const result = await addSongCore(SLACK_ID, {
      youtube_url: "https://www.youtube.com/watch?v=abc123abc12",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.status).toBe(400);
      expect(result.error).toContain("too long");
    }
  });

  it("allows song when duration_seconds is null (unknown duration)", async () => {
    setAppState("max_song_duration", "300"); // 5 min limit
    mockFetchVideoMetadata.mockResolvedValueOnce({
      title: "Unknown Duration",
      thumbnail_url: "https://img.youtube.com/vi/abc123/hqdefault.jpg",
      embeddable: true,
      tags: [],
      duration_seconds: null,
    });
    const result = await addSongCore(SLACK_ID, {
      youtube_url: "https://www.youtube.com/watch?v=abc123abc12",
    });
    expect(result.success).toBe(true);
  });

  it("allows admin to add song that exceeds the limit", async () => {
    setAppState("max_song_duration", "300"); // 5 min limit
    mockFetchVideoMetadata.mockResolvedValueOnce({
      title: "Admin Long Song",
      thumbnail_url: "https://img.youtube.com/vi/abc123/hqdefault.jpg",
      embeddable: true,
      tags: [],
      duration_seconds: 600, // 10 min
    });
    const result = await addSongCore(ADMIN_SLACK_ID_TEST, {
      youtube_url: "https://www.youtube.com/watch?v=abc123abc12",
    });
    expect(result.success).toBe(true);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm test:server -- --testPathPattern=add-song-duration`
Expected: FAIL — `getMaxSongDuration` not yet imported/called, duration check doesn't exist

**Step 3: Add `getMaxSongDuration()` to `slack-notify.ts`**

In `packages/server/src/lib/slack-notify.ts`, add after `getFlagThreshold()`:

```typescript
import { DAILY_SONG_LIMIT, FLAG_THRESHOLD, MAX_SONG_DURATION } from "@music-player/shared";

export function getMaxSongDuration(): number {
  const raw = getAppState("max_song_duration");
  if (raw === null) return MAX_SONG_DURATION;
  const parsed = Number.parseInt(raw, 10);
  return Number.isNaN(parsed) || parsed < 0 ? MAX_SONG_DURATION : parsed;
}
```

**Step 4: Enforce duration limit in `addSongCore`**

In `packages/server/src/lib/add-song.ts`:

1. Add `getMaxSongDuration` to the import from `./slack-notify.js`:
```typescript
import { getDailySongLimit, getMaxSongDuration } from "./slack-notify.js";
```

2. After the genre block check (after line 112, before the `let song: Song;`), add:
```typescript
  // Check max song duration (admins bypass this)
  const maxDuration = getMaxSongDuration();
  if (
    !isPrivilegedUser &&
    maxDuration > 0 &&
    metadata.duration_seconds !== null &&
    metadata.duration_seconds > maxDuration
  ) {
    const limitMin = Math.round(maxDuration / 60);
    const songMin = Math.round(metadata.duration_seconds / 60);
    return {
      success: false,
      error: `Song is too long (${songMin} min). Maximum allowed is ${limitMin} min.`,
      status: 400,
    };
  }
```

**Step 5: Run tests to verify they pass**

Run: `pnpm test:server -- --testPathPattern=add-song-duration`
Expected: PASS (all 5 tests)

**Step 6: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 7: Commit**

```bash
git add packages/server/src/lib/slack-notify.ts packages/server/src/lib/add-song.ts packages/server/src/lib/add-song-duration.test.ts
git commit -m "feat: enforce max song duration in addSongCore, add getMaxSongDuration helper"
```

---

## Task 3: Extend server settings routes

**Files:**
- Modify: `packages/server/src/routes/internal/admin-users.ts`

**Step 1: Update `updateSettingsSchema`**

In `packages/server/src/routes/internal/admin-users.ts`, update the schema (line 78):

```typescript
const updateSettingsSchema = z.object({
  daily_song_limit: z.number().int().min(0).max(100),
  flag_threshold: z.number().int().min(1).max(50),
  max_song_duration: z.number().int().min(0).max(21600), // max 6 hours in seconds
});
```

**Step 2: Update `GET /settings` route to include `max_song_duration`**

Update the `app.post("/settings", ...)` handler (line 83):

```typescript
app.post("/settings", (c) => {
  const result: AppSettings = {
    daily_song_limit: getDailySongLimit(),
    flag_threshold: getFlagThreshold(),
    max_song_duration: getMaxSongDuration(),
  };
  return c.json({ success: true, data: result });
});
```

**Step 3: Update `POST /settings/update` route**

Add `getMaxSongDuration` to the import and update the update handler (line 91):

First, add `getMaxSongDuration` to the import from `../../lib/slack-notify.js`.

Then update the handler:

```typescript
app.post("/settings/update", async (c): Promise<Response> => {
  const [body, err] = await validate(updateSettingsSchema, c);
  if (err !== null) return err;
  setAppState("daily_song_limit", String(body.daily_song_limit));
  setAppState("flag_threshold", String(body.flag_threshold));
  setAppState("max_song_duration", String(body.max_song_duration));
  const result: AppSettings = {
    daily_song_limit: body.daily_song_limit,
    flag_threshold: body.flag_threshold,
    max_song_duration: body.max_song_duration,
  };
  return c.json({ success: true, data: result });
});
```

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 5: Commit**

```bash
git add packages/server/src/routes/internal/admin-users.ts
git commit -m "feat: include max_song_duration in settings routes"
```

---

## Task 4: Extend web server functions and update `SongPreview` in preview endpoint

**Files:**
- Modify: `packages/web/src/lib/admin.ts`
- Modify: `packages/server/src/routes/internal/songs.ts` (preview route — include `duration_seconds` in response)

### Part A: Fix preview route to return `duration_seconds`

In `packages/server/src/routes/internal/songs.ts`, update the `/preview` handler (line 59):

```typescript
app.post("/preview", async (c) => {
  const [data, error] = await validate(previewSchema, c);
  if (error) return error;

  const youtubeId = extractYoutubeId(data.youtube_url);
  if (!youtubeId) {
    return c.json({ success: false, error: "Invalid YouTube URL" }, 400);
  }

  const metadata = await fetchVideoMetadata(youtubeId);
  if (!metadata) {
    return c.json({ success: false, error: "Video not found or unavailable" }, 400);
  }

  const preview: SongPreview = {
    youtube_id: youtubeId,
    title: metadata.title,
    thumbnail_url: metadata.thumbnail_url,
    embeddable: metadata.embeddable,
    duration_seconds: metadata.duration_seconds,  // add this line
  };

  return c.json({ success: true, data: preview });
});
```

### Part B: Update web `updateSettingsSchema` and `updateSettings`

In `packages/web/src/lib/admin.ts`, update the schema and server function:

```typescript
const updateSettingsSchema = z.object({
  daily_song_limit: z.number().int().min(0).max(100),
  flag_threshold: z.number().int().min(1).max(50),
  max_song_duration: z.number().int().min(0).max(21600),
});
```

The `updateSettings` server function already spreads `data` into the request body, so no further changes needed there.

**Step 1: Apply both changes**

**Step 2: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/server/src/routes/internal/songs.ts packages/web/src/lib/admin.ts
git commit -m "feat: include duration_seconds in SongPreview response, update settings schema"
```

---

## Task 5: Admin settings UI — add Max Song Duration card

**Files:**
- Modify: `packages/web/src/routes/_app/admin/settings.tsx`

**Step 1: Add state for duration input**

In `SettingsPage`, after `const [thresholdInput, setThresholdInput] = useState<string>("");` (line 88), add:

```typescript
const [durationInput, setDurationInput] = useState<string>("");
```

**Step 2: Initialize from loaded settings**

After the `thresholdInput` `useEffect` block (line 96), add:

```typescript
useEffect(() => {
  if (settings !== undefined && durationInput === "") {
    // Convert stored seconds to minutes for display
    setDurationInput(String(Math.round((settings.max_song_duration ?? 0) / 60)));
  }
}, [settings, durationInput]);
```

**Step 3: Add mutation**

After `flagMutation` (line 79), add:

```typescript
const durationMutation = useMutation({
  mutationFn: (data: { daily_song_limit: number; flag_threshold: number; max_song_duration: number }) =>
    updateSettings({ data }),
  onSuccess: (updated) => {
    queryClient.setQueryData(["admin", "settings"], updated);
  },
});
```

**Step 4: Add submit handler**

After `handleFlagThresholdSubmit` (line 110), add:

```typescript
function handleDurationSubmit(e: FormEvent): void {
  e.preventDefault();
  const minutes = Number.parseInt(durationInput, 10);
  if (Number.isNaN(minutes) || minutes < 0 || minutes > 360) return;
  const seconds = minutes * 60;
  durationMutation.mutate({
    daily_song_limit: settings?.daily_song_limit ?? 5,
    flag_threshold: settings?.flag_threshold ?? 5,
    max_song_duration: seconds,
  });
}
```

**Step 5: Add the UI card**

After the Flag Threshold card's closing `</div>` (after line 202), add the Max Song Duration card:

```tsx
{/* Max Song Duration */}
<div className="rounded-xl bg-surface p-4 flex flex-col gap-4">
  <div className="flex flex-col gap-1">
    <span className="text-sm font-semibold text-text-primary">Max Song Duration</span>
    <span className="text-xs text-text-muted">
      Maximum song length in minutes. Set to 0 for no limit.
    </span>
  </div>
  <form onSubmit={handleDurationSubmit} className="flex items-center gap-3">
    <input
      type="number"
      min={0}
      max={360}
      value={durationInput}
      onChange={(e) => setDurationInput(e.target.value === "" ? "0" : e.target.value)}
      className="w-24 rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-1 focus:ring-green-accent [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      placeholder={String(Math.round((settings?.max_song_duration ?? 0) / 60))}
    />
    <button
      type="submit"
      disabled={
        durationMutation.isPending ||
        durationInput === "" ||
        Number.parseInt(durationInput, 10) * 60 === (settings?.max_song_duration ?? 0)
      }
      className="rounded-lg bg-green-accent px-4 py-2 text-xs font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-40 flex items-center gap-1.5"
    >
      {durationMutation.isPending ? <Spinner /> : "Save"}
    </button>
    {durationMutation.isSuccess && <span className="text-xs text-green-accent">Saved</span>}
  </form>
  <p className="text-xs text-text-muted">
    Current limit:{" "}
    <span className="font-semibold text-text-primary">
      {settings === undefined
        ? "Loading..."
        : (settings.max_song_duration ?? 0) === 0
          ? "Unlimited"
          : `${Math.round(settings.max_song_duration / 60)} min`}
    </span>
  </p>
</div>
```

**Step 6: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 7: Commit**

```bash
git add packages/web/src/routes/_app/admin/settings.tsx
git commit -m "feat: add Max Song Duration setting card to admin settings page"
```

---

## Task 6: Preview warning in `AddSongSection`

**Files:**
- Modify: `packages/web/src/components/AddSongSection.tsx`

The goal: when a song preview loads and `duration_seconds` exceeds `max_song_duration`, show a warning banner and disable the Add button.

**Step 1: Fetch settings in the component**

`AddSongSection` currently doesn't fetch `AppSettings`. We need `max_song_duration` available. The cleanest approach is to add a lightweight `fetchSettings` query — it's already cached by TanStack Query if the user visited admin settings, or will run once here.

At the top of `AddSongSection`, add the import:
```typescript
import { fetchSettings } from "../lib/admin.js";
import type { AppSettings } from "@music-player/shared";
```

Inside the component body, add the query after the existing `todayCount` query:
```typescript
const { data: appSettings } = useQuery<AppSettings>({
  queryKey: ["admin", "settings"],
  queryFn: () => fetchSettings(),
  staleTime: 60_000,
});
```

**Step 2: Compute duration warning**

After `const isAtLimit = ...` (line 154), add:

```typescript
const maxDuration = appSettings?.max_song_duration ?? 0;
const previewDuration = preview?.duration_seconds ?? null;
const isTooLong =
  maxDuration > 0 && previewDuration !== null && previewDuration > maxDuration;
```

**Step 3: Update `isAddDisabled`**

Update `isAddDisabled` (line 156) to include `isTooLong`:

```typescript
const isAddDisabled = canImportPlaylist
  ? !url || isActionPending || isOffline
  : !url || !preview || isAtLimit || isTooLong || isActionPending || isOffline;
```

**Step 4: Add warning banner in JSX**

After the `{isAtLimit && ...}` block (line 322), add:

```tsx
{isTooLong && previewDuration !== null && (
  <p className="text-sm font-medium text-red-accent">
    This song is too long ({Math.round(previewDuration / 60)} min) and cannot be added. Limit is{" "}
    {Math.round(maxDuration / 60)} min.
  </p>
)}
```

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 6: Commit**

```bash
git add packages/web/src/components/AddSongSection.tsx
git commit -m "feat: show duration warning and disable Add button when song exceeds max duration"
```

---

## Task 7: Final verification

**Step 1: Run all server tests**

Run: `pnpm test:server`
Expected: All tests pass

**Step 2: Run full typecheck and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 3: Manual smoke test (dev server)**

Start both servers: `pnpm dev`

1. Go to `/admin/settings` — verify "Max Song Duration" card appears with "Unlimited" as current value
2. Set max duration to 5 minutes (enter `5`, click Save) — verify saved confirmation
3. Go to main page, paste a YouTube URL for a song longer than 5 minutes — verify warning banner appears in preview and Add button is disabled
4. Paste a YouTube URL for a song shorter than 5 minutes — verify no warning, Add button works
5. Set max duration back to 0 — verify long songs can be added again

**Step 4: Final commit (if any remaining changes)**

```bash
git add -A
git commit -m "chore: max song duration feature complete"
```
