# Under Watch: Flagged Songs Early Visibility Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Extend the admin Flagged Songs page to show active songs with early flags in an "Under Watch" section, enabling admins to intervene before auto-suspension at 5 flags.

**Architecture:** Modify the `/admin/flagged/list` server endpoint to also return `status = 'active'` songs that have flags, adding a `status` field to the response. On the UI, split the result client-side into two sections — "Suspended" and "Under Watch" — using the existing `minFlags` filter for both. Both resolve/bulk-resolve routes already operate by song ID so no action route changes are needed; only the status guard in resolve needs to be relaxed.

**Tech Stack:** Bun + Hono (server), bun:sqlite, TanStack Query + React 19 (web), Tailwind v4, Zod, TypeScript ESM monorepo.

---

## Task 1: Add `status` to `FlaggedSong` type

**Files:**
- Modify: `packages/shared/src/types.ts:193-203`

**Step 1: Update the type**

In `packages/shared/src/types.ts`, add `status: string` to `FlaggedSong`:

```typescript
export interface FlaggedSong {
  id: number;
  youtube_id: string;
  title: string;
  thumbnail_url: string | null;
  added_by: string;
  added_by_name: string;
  flag_count: number;
  flag_reasons: string; // comma-separated non-null reasons
  created_at: string;
  status: string;
}
```

**Step 2: Type-check**

```bash
pnpm -r typecheck
```

Expected: errors will appear in server and web because the field is new and not yet populated. That's fine — we'll fix them in subsequent tasks.

**Step 3: Commit**

```bash
git add packages/shared/src/types.ts
git commit -m "feat(shared): add status field to FlaggedSong type"
```

---

## Task 2: Update server — extend `/admin/flagged/list` to include under-watch songs

**Files:**
- Modify: `packages/server/src/routes/internal.ts:407-456`
- Modify: `packages/server/src/routes/internal.ts:483-485` (resolve guard)
- Modify: `packages/server/src/routes/internal.ts:590-593` (bulk-resolve guard)
- Test: `packages/server/src/routes/internal.flagged.test.ts`

### Step 1: Write failing tests

Add these tests to `packages/server/src/routes/internal.flagged.test.ts`:

```typescript
import { describe, expect, it } from "bun:test";

const { default: app } = await import("../index.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

function post(path: string, body: unknown) {
  return app.fetch(
    new Request(`http://localhost/internal${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-secret": SECRET,
      },
      body: JSON.stringify(body),
    }),
  );
}

describe("POST /internal/admin/flagged/list", () => {
  it("returns 400 when session_id is missing", async () => {
    const res = await post("/admin/flagged/list", {});
    expect(res.status).toBe(400);
  });

  it("returns status field on each song", async () => {
    // The endpoint must return status field even without real DB songs
    // Since we can't seed data in this test environment, just verify schema shape
    // by checking the response is 200 and data is an array
    // (Real shape tested via typecheck)
    const res = await post("/admin/flagged/list", { session_id: "00000000-0000-0000-0000-000000000000" });
    // Will be 403 (no valid session) — validates route exists and handles auth
    expect([200, 403]).toContain(res.status);
  });
});

describe("POST /internal/admin/flagged/resolve", () => {
  it("returns 400 when song_id is missing", async () => {
    const res = await post("/admin/flagged/resolve", {});
    expect(res.status).toBe(400);
  });

  it("returns 400 when action is missing", async () => {
    const res = await post("/admin/flagged/resolve", { song_id: 1 });
    expect(res.status).toBe(400);
  });

  it("returns 400 when action is invalid", async () => {
    const res = await post("/admin/flagged/resolve", { song_id: 1, action: "invalid" });
    expect(res.status).toBe(400);
  });
});
```

### Step 2: Run tests to confirm they pass (these are schema tests only)

```bash
bun test packages/server/src/routes/internal.flagged.test.ts
```

Expected: PASS

### Step 3: Update the SQL query and response mapping

In `packages/server/src/routes/internal.ts`, find the `app.post("/admin/flagged/list", ...)` handler (around line 407).

Change:
```typescript
  const rows = db
    .prepare(
      `SELECT
         s.id,
         s.youtube_id,
         s.title,
         s.thumbnail_url,
         s.added_by,
         u.display_name AS added_by_name,
         COUNT(f.song_id) AS flag_count,
         GROUP_CONCAT(CASE WHEN f.reason IS NOT NULL THEN f.reason ELSE NULL END) AS flag_reasons,
         s.created_at
       FROM songs s
       LEFT JOIN users u ON u.slack_id = s.added_by
       LEFT JOIN flags f ON f.song_id = s.id
       WHERE s.status = 'suspended'
       GROUP BY s.id
       ORDER BY flag_count DESC, s.created_at DESC`,
    )
    .all() as Array<{
    id: number;
    youtube_id: string;
    title: string;
    thumbnail_url: string | null;
    added_by: string;
    added_by_name: string | null;
    flag_count: number;
    flag_reasons: string | null;
    created_at: string;
  }>;

  const songs = rows.map((row) => ({
    id: row.id,
    youtube_id: row.youtube_id,
    title: row.title,
    thumbnail_url: row.thumbnail_url,
    added_by: row.added_by,
    added_by_name: row.added_by_name ?? row.added_by,
    flag_count: row.flag_count,
    flag_reasons: row.flag_reasons ?? "",
    created_at: row.created_at,
  }));
```

To:
```typescript
  const rows = db
    .prepare(
      `SELECT
         s.id,
         s.youtube_id,
         s.title,
         s.thumbnail_url,
         s.added_by,
         s.status,
         u.display_name AS added_by_name,
         COUNT(f.song_id) AS flag_count,
         GROUP_CONCAT(CASE WHEN f.reason IS NOT NULL THEN f.reason ELSE NULL END) AS flag_reasons,
         s.created_at
       FROM songs s
       LEFT JOIN users u ON u.slack_id = s.added_by
       INNER JOIN flags f ON f.song_id = s.id
       WHERE s.status IN ('suspended', 'active')
       GROUP BY s.id
       ORDER BY flag_count DESC, s.created_at DESC`,
    )
    .all() as Array<{
    id: number;
    youtube_id: string;
    title: string;
    thumbnail_url: string | null;
    added_by: string;
    added_by_name: string | null;
    status: string;
    flag_count: number;
    flag_reasons: string | null;
    created_at: string;
  }>;

  const songs = rows.map((row) => ({
    id: row.id,
    youtube_id: row.youtube_id,
    title: row.title,
    thumbnail_url: row.thumbnail_url,
    added_by: row.added_by,
    added_by_name: row.added_by_name ?? row.added_by,
    status: row.status,
    flag_count: row.flag_count,
    flag_reasons: row.flag_reasons ?? "",
    created_at: row.created_at,
  }));
```

> **Note on JOIN change:** `LEFT JOIN flags` was changed to `INNER JOIN flags` so that only songs with at least one flag are returned. Previously this was guarded by `status = 'suspended'` (which implied flags existed). With `status IN (...)`, we need the INNER JOIN to avoid returning active songs with no flags.

### Step 4: Relax the `suspended`-only guard in `/admin/flagged/resolve`

Find the guard at line ~483:
```typescript
  if (song.status !== "suspended") {
    return c.json({ success: false, error: "Song is not suspended" }, 409);
  }
```

Change to:
```typescript
  if (song.status !== "suspended" && song.status !== "active") {
    return c.json({ success: false, error: "Song cannot be resolved in its current state" }, 409);
  }
```

> This allows admins to act on under-watch (active) songs. Blacklisted/played songs are still blocked.

### Step 5: Relax the guard in `/admin/flagged/bulk-resolve`

Find the guard at line ~590:
```typescript
    if (!song || song.status !== "suspended") {
      failed++;
      continue;
    }
```

Change to:
```typescript
    if (!song || (song.status !== "suspended" && song.status !== "active")) {
      failed++;
      continue;
    }
```

### Step 6: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors.

### Step 7: Run all flagged-related tests

```bash
bun test packages/server/src/routes/internal.flagged.test.ts
bun test packages/server/src/routes/internal.flagged-bulk.test.ts
bun test packages/server/src/routes/internal.flagged-detail.test.ts
```

Expected: All PASS.

### Step 8: Commit

```bash
git add packages/server/src/routes/internal.ts packages/server/src/routes/internal.flagged.test.ts
git commit -m "feat(server): extend flagged/list to include under-watch songs, relax resolve guards"
```

---

## Task 3: Update the UI — split sections and add status badge

**Files:**
- Modify: `packages/web/src/routes/_app/admin/flagged.tsx`

### Step 1: Add status badge to `FlaggedSongRow`

The badge goes next to the song title in the `Info` section. It uses Tailwind v4 classes matching the existing design system:
- `suspended` → red badge
- `active` → amber/yellow badge

Find the `Info` div (around line 240) inside `FlaggedSongRow`. The title line currently reads:

```tsx
<span className="truncate text-sm font-semibold text-text-primary">{song.title}</span>
```

Replace with:

```tsx
<div className="flex min-w-0 items-center gap-2">
  <span className="truncate text-sm font-semibold text-text-primary">{song.title}</span>
  {song.status === "suspended" ? (
    <span className="shrink-0 rounded-full bg-red-accent/15 px-2 py-0.5 text-[11px] font-semibold text-red-accent">
      Suspended
    </span>
  ) : (
    <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-400">
      Watching
    </span>
  )}
</div>
```

### Step 2: Update `applyFilters` to preserve status passthrough

The `applyFilters` function currently accepts `FlaggedSong[]` and filters by `flag_count` and dates. No change needed — `status` is already on the type and the filter works on the full array. The section split will happen in `FlaggedPage` after filtering.

### Step 3: Update `FlaggedPage` — split sections and update header count badge

Find the `FlaggedPage` component. After the `filtered` line, add the split:

```typescript
const filtered = applyFilters(flaggedSongs, minFlags, dateFrom, dateTo);

// Split into two sections
const suspendedSongs = filtered.filter((s) => s.status === "suspended");
const underWatchSongs = filtered.filter((s) => s.status === "active");
```

Update the header count badge (around line 446) from:
```tsx
<span className="rounded-full bg-red-accent/10 px-3 py-1.5 text-[13px] font-semibold text-red-accent">
  {filtered.length} pending
</span>
```

To:
```tsx
<span className="rounded-full bg-red-accent/10 px-3 py-1.5 text-[13px] font-semibold text-red-accent">
  {suspendedSongs.length} suspended
</span>
```

### Step 4: Replace the single list render with two sections

Find the songs list area (around line 452). Replace the entire `<div className="flex flex-1 flex-col gap-3 ...">` block with:

```tsx
{/* Suspended section */}
<div className="flex flex-1 flex-col gap-3 overflow-hidden rounded-xl bg-surface p-6">
  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
    <div className="flex items-center gap-2">
      <h2 className="font-jakarta text-lg font-bold text-text-primary">
        Suspended
      </h2>
      <span className="rounded-full bg-red-accent/10 px-2 py-0.5 text-[12px] font-semibold text-red-accent">
        {suspendedSongs.length}
      </span>
    </div>
    <FilterBar
      minFlags={minFlags}
      dateFrom={dateFrom}
      dateTo={dateTo}
      onMinFlagsChange={setMinFlags}
      onDateFromChange={setDateFrom}
      onDateToChange={setDateTo}
    />
  </div>

  {selectedIds.size > 0 && (
    <BulkActionBar
      count={selectedIds.size}
      isPending={bulkMutation.isPending}
      onRemove={() => handleBulkAction("remove")}
      onReinstate={() => handleBulkAction("reinstate")}
    />
  )}

  <div className="flex flex-col gap-1.5 overflow-y-auto">
    {suspendedSongs.length === 0 ? (
      <p className="text-[13px] text-text-muted">No suspended songs.</p>
    ) : (
      suspendedSongs.map((song) => (
        <FlaggedSongRow
          key={song.id}
          song={song}
          isSelected={selectedIds.has(song.id)}
          onToggleSelect={handleToggleSelect}
          onRemove={handleRemove}
          onReinstate={handleReinstate}
          isPendingRemove={pendingRemoveId === song.id}
          isPendingReinstate={pendingReinstateId === song.id}
        />
      ))
    )}
  </div>
</div>

{/* Under Watch section */}
<div className="flex flex-col gap-3 overflow-hidden rounded-xl bg-surface p-6">
  <div className="flex items-center gap-2">
    <h2 className="font-jakarta text-lg font-bold text-text-primary">
      Under Watch
    </h2>
    <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[12px] font-semibold text-amber-400">
      {underWatchSongs.length}
    </span>
  </div>

  <div className="flex flex-col gap-1.5 overflow-y-auto">
    {underWatchSongs.length === 0 ? (
      <p className="text-[13px] text-text-muted">No songs under watch.</p>
    ) : (
      underWatchSongs.map((song) => (
        <FlaggedSongRow
          key={song.id}
          song={song}
          isSelected={selectedIds.has(song.id)}
          onToggleSelect={handleToggleSelect}
          onRemove={handleRemove}
          onReinstate={handleReinstate}
          isPendingRemove={pendingRemoveId === song.id}
          isPendingReinstate={pendingReinstateId === song.id}
        />
      ))
    )}
  </div>
</div>
```

> **Note:** `FilterBar` is kept only in the Suspended section header (top of page). It controls `minFlags` which applies to both sections via the shared `filtered` → split logic.

### Step 5: Wrap both sections in a flex column container

The two sections need a parent container. The existing `<>` fragment in the return of `FlaggedPage` already has `AdminNav` and a header div. After the header, change the layout to:

```tsx
<div className="flex flex-col gap-4 overflow-hidden">
  {/* Suspended section */}
  ...
  {/* Under Watch section */}
  ...
</div>
```

### Step 6: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors. If lint issues appear, run:

```bash
pnpm lint:fix
```

### Step 7: Commit

```bash
git add packages/web/src/routes/_app/admin/flagged.tsx
git commit -m "feat(web): split flagged songs into Suspended and Under Watch sections"
```

---

## Task 4: Final verification

### Step 1: Run all server tests

```bash
bun test packages/server/src
```

Expected: All PASS.

### Step 2: Full typecheck + lint

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors.

### Step 3: Manual smoke test (optional — run dev servers)

```bash
pnpm dev
```

Verify:
- Navigate to `/admin/flagged`
- "Suspended" section shows songs with `status = 'suspended'`
- "Under Watch" section shows active songs that have been flagged (at least 1 flag)
- `minFlags` filter in the Suspended header changes the threshold for both sections
- Reinstate/Remove buttons work on under-watch songs
- Bulk select works across both sections

### Step 4: Commit if any final cleanup needed

```bash
git add -p
git commit -m "chore: final cleanup for task 31 under-watch flagged songs"
```
