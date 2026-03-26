# Lucky Skip UI Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Add a Lucky Skip button to the Dashboard's Now Playing panel that lets users spend their one weekly skip to move the current song to the end of the queue.

**Architecture:** The skip feature's data model and server routes (`/internal/skips/use`, `/internal/skips/status`) already exist in `packages/server`. This plan adds: (1) a `useLuckySkip` server function and a `fetchSkipStatus` server function in `packages/web/src/lib/skips.ts`, (2) a `SkipModal` confirmation dialog component, and (3) a `LuckySkipButton` component wired into the existing `NowPlayingPanel` in the dashboard route.

**Tech Stack:** TanStack Start server functions, TanStack Query (useMutation + useQuery), React 19, Tailwind v4, Zod, Lucide-react icons

---

## Design Reference

**Design file:** `designs/screen-1-dashboard.pen`

### Design Tokens

| Token | Value | Usage |
|---|---|---|
| `page-bg` | `#121212` | Page background |
| `surface` | `#1E1E1E` | Card / panel surface |
| `surface-elevated` | `#282828` | Elevated surface, modal background |
| `surface-hover` | `#333333` | Hover state for surfaces |
| `text-primary` | `#FFFFFF` | Primary text |
| `text-secondary` | `#B3B3B3` | Secondary / label text |
| `text-muted` | `#6A6A6A` | Disabled / placeholder text |
| `green-accent` | `#1DB954` | Primary accent |
| `green-hover` | `#1ED760` | Green hover state |
| `orange-accent` | `#FF6B35` | Secondary accent |
| `red-accent` | `#E74C3C` | Destructive / alert |
| `border` | `#333333` | Divider color |

**Fonts:** `Inter` (UI text), `Plus Jakarta Sans` (display/titles)

### Now Playing Panel Structure

The `NowPlayingPanel` is a `w-[380px]` vertical flex column with `bg-surface` and `p-6` padding. Its children in order:
1. `NOW PLAYING` label row (green dot + green text)
2. Album artwork `h-[240px] w-full rounded-xl object-cover`
3. Song info: title (`font-jakarta text-[22px] font-bold text-text-primary`)
4. Controls row: `Added by @name` + vote button (flexbox, `items-center justify-between`)
5. **[NEW]** Lucky Skip button — full-width, below the controls row

### Button States (from task spec)

- **Available:** `⚡ Lucky Skip (1 remaining this week)` — orange accent, enabled
- **Used:** `Skip used this week` — muted text, `cursor-not-allowed`, greyed out
- **Hidden:** when `nowPlaying` is null (no song playing)

---

## Pre-flight Check

Before starting: confirm Task 15's server routes exist by running:
```bash
grep -n "skips/use\|skips/status" packages/server/src/routes/internal.ts
```
Expected: both routes found. If not found, stop and report — this plan depends on them.

---

## Task 1: Add `fetchSkipStatus` and `useLuckySkip` server functions

**Files:**
- Create: `packages/web/src/lib/skips.ts`

### Step 1: Write the file

```typescript
// packages/web/src/lib/skips.ts
import type { SkipStatus, SkipUseResult } from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

const useSkipInputSchema = z.object({
  song_id: z.number().int().positive(),
});

export const fetchSkipStatus = createServerFn({ method: "POST" }).handler(
  async (): Promise<SkipStatus> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) return { used: false, iso_week: "" };
    return forwardToServer<SkipStatus>("/skips/status", { session_id: sessionId });
  },
);

export const useLuckySkip = createServerFn({ method: "POST" })
  .inputValidator(useSkipInputSchema)
  .handler(async ({ data }): Promise<SkipUseResult> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<SkipUseResult>("/skips/use", {
      session_id: sessionId,
      song_id: data.song_id,
    });
  });
```

### Step 2: Type-check

```bash
pnpm -r typecheck
```
Expected: No errors

### Step 3: Commit

```bash
git add packages/web/src/lib/skips.ts
git commit -m "feat(lucky-skip): add fetchSkipStatus and useLuckySkip server functions"
```

---

## Task 2: Create `SkipModal` confirmation dialog component

**Files:**
- Create: `packages/web/src/components/SkipModal.tsx`

This follows the exact same pattern as `FlagModal.tsx` — a fixed overlay with a centered dialog.

### Step 1: Write the component

```typescript
// packages/web/src/components/SkipModal.tsx
import type { ReactNode } from "react";

interface SkipModalProps {
  onConfirm: () => void;
  onCancel: () => void;
}

export function SkipModal({ onConfirm, onCancel }: SkipModalProps): ReactNode {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ backgroundColor: "rgba(0,0,0,0.7)" }}
    >
      <div className="flex w-[400px] flex-col gap-5 rounded-xl bg-surface-elevated p-6">
        <div className="flex flex-col gap-1">
          <span className="text-base font-semibold text-text-primary">Use your Lucky Skip?</span>
          <span className="text-[13px] text-text-secondary">
            This will move the current song to the end of the queue.
          </span>
          <span className="mt-1 text-[13px] text-text-muted">
            You won&apos;t get another skip until next Monday.
          </span>
        </div>
        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg bg-surface-hover px-4 py-2 text-sm text-text-primary transition-colors hover:bg-border"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-lg bg-orange-accent px-4 py-2 text-sm font-semibold text-text-primary transition-opacity hover:opacity-90"
          >
            Skip Song
          </button>
        </div>
      </div>
    </div>
  );
}
```

### Step 2: Type-check

```bash
pnpm -r typecheck
```
Expected: No errors

### Step 3: Commit

```bash
git add packages/web/src/components/SkipModal.tsx
git commit -m "feat(lucky-skip): add SkipModal confirmation dialog component"
```

---

## Task 3: Create `LuckySkipButton` component

**Files:**
- Create: `packages/web/src/components/LuckySkipButton.tsx`

### Step 1: Write the component

```typescript
// packages/web/src/components/LuckySkipButton.tsx
import { useState } from "react";
import type { ReactNode } from "react";
import { SkipModal } from "./SkipModal.js";

interface LuckySkipButtonProps {
  songId: number;
  skipUsed: boolean;
  onSkip: (songId: number) => void;
  isPending: boolean;
}

export function LuckySkipButton({
  songId,
  skipUsed,
  onSkip,
  isPending,
}: LuckySkipButtonProps): ReactNode {
  const [showModal, setShowModal] = useState(false);

  if (skipUsed) {
    return (
      <button
        type="button"
        disabled
        className="w-full cursor-not-allowed rounded-lg bg-surface-elevated px-4 py-2.5 text-sm text-text-muted"
      >
        Skip used this week
      </button>
    );
  }

  const handleConfirm = (): void => {
    setShowModal(false);
    onSkip(songId);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setShowModal(true)}
        disabled={isPending}
        className="w-full rounded-lg bg-surface-elevated px-4 py-2.5 text-sm font-semibold text-orange-accent transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-50"
      >
        ⚡ Lucky Skip (1 remaining this week)
      </button>
      {showModal && (
        <SkipModal onConfirm={handleConfirm} onCancel={() => setShowModal(false)} />
      )}
    </>
  );
}
```

### Step 2: Type-check

```bash
pnpm -r typecheck
```
Expected: No errors

### Step 3: Commit

```bash
git add packages/web/src/components/LuckySkipButton.tsx
git commit -m "feat(lucky-skip): add LuckySkipButton component"
```

---

## Task 4: Wire `LuckySkipButton` into the Dashboard's `NowPlayingPanel`

**Files:**
- Modify: `packages/web/src/routes/_app/index.tsx`

This is the main integration task. The dashboard route needs to:
1. Fetch the current user's skip status on load
2. Show the `LuckySkipButton` inside `NowPlayingPanel` when a song is playing
3. Use a `useMutation` to call `useLuckySkip` and invalidate queries on success

### Step 1: Add skip query + mutation to `DashboardPage`

In `packages/web/src/routes/_app/index.tsx`, make the following changes:

**Add imports at the top** (after existing imports):
```typescript
import { fetchSkipStatus, useLuckySkip } from "../../lib/skips.js";
import { LuckySkipButton } from "../../components/LuckySkipButton.js";
```

**Update the loader** to also pre-fetch skip status (add `fetchSkipStatus()` to the loader's `Promise.all`):
```typescript
loader: () =>
  Promise.all([fetchDashboardStats(), fetchNowPlaying(), fetchTodayPlaylist(), fetchSkipStatus()]),
```

**Add `skipStatus` query inside `DashboardPage`** (after the existing `playlist` query):
```typescript
const { data: skipStatus } = useSuspenseQuery({
  queryKey: ["skip-status"],
  queryFn: () => fetchSkipStatus(),
  refetchInterval: PLAYLIST_POLL_INTERVAL_MS,
  staleTime: PLAYLIST_POLL_INTERVAL_MS,
});
```

**Add `skipMutation` inside `DashboardPage`** (after `voteMutation`):
```typescript
const skipMutation = useMutation({
  mutationFn: (songId: number) => useLuckySkip({ data: { song_id: songId } }),
  onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: ["now-playing"] });
    queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
    queryClient.invalidateQueries({ queryKey: ["skip-status"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
  },
});
```

**Update the `NowPlayingPanel` JSX call** to pass skip props:
```typescript
<NowPlayingPanel
  song={nowPlaying ?? null}
  onVote={(id) => voteMutation.mutate(id)}
  skipUsed={skipStatus?.used ?? false}
  onSkip={(id) => skipMutation.mutate(id)}
  isSkipPending={skipMutation.isPending}
/>
```

### Step 2: Update `NowPlayingPanelProps` and `NowPlayingPanel`

Update the props interface:
```typescript
interface NowPlayingPanelProps {
  song: NowPlaying | null;
  onVote: (songId: number) => void;
  skipUsed: boolean;
  onSkip: (songId: number) => void;
  isSkipPending: boolean;
}
```

Update `NowPlayingPanel` signature and add `LuckySkipButton` below the controls row:
```typescript
function NowPlayingPanel({
  song,
  onVote,
  skipUsed,
  onSkip,
  isSkipPending,
}: NowPlayingPanelProps): ReactNode {
  if (!song) {
    return (
      <div className="flex w-[380px] shrink-0 flex-col items-center justify-center gap-3 rounded-xl bg-surface p-6">
        <p className="text-sm text-text-muted">Nothing playing right now.</p>
      </div>
    );
  }

  const thumbnail =
    song.thumbnail_url ?? `https://img.youtube.com/vi/${song.youtube_id}/mqdefault.jpg`;

  return (
    <div className="flex w-[380px] shrink-0 flex-col gap-5 rounded-xl bg-surface p-6">
      {/* NOW PLAYING label */}
      <div className="flex items-center gap-2">
        <span className="h-2 w-2 rounded-full bg-green-accent" />
        <span className="text-[11px] font-bold tracking-[1.5px] text-green-accent">
          NOW PLAYING
        </span>
      </div>

      {/* Artwork */}
      <img src={thumbnail} alt={song.title} className="h-[240px] w-full rounded-xl object-cover" />

      {/* Song info */}
      <div className="flex flex-col gap-1.5">
        <span className="font-jakarta text-[22px] font-bold leading-tight text-text-primary">
          {song.title}
        </span>
      </div>

      {/* Controls row */}
      <div className="flex items-center justify-between">
        <span className="text-[12px] text-text-muted">Added by @{song.added_by_name}</span>
        <NpVoteButton voteCount={song.vote_count} onVote={() => onVote(song.id)} />
      </div>

      {/* Lucky Skip button */}
      <LuckySkipButton
        songId={song.id}
        skipUsed={skipUsed}
        onSkip={onSkip}
        isPending={isSkipPending}
      />
    </div>
  );
}
```

### Step 3: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```
Expected: No errors

### Step 4: Commit

```bash
git add packages/web/src/routes/_app/index.tsx
git commit -m "feat(lucky-skip): wire LuckySkipButton into NowPlayingPanel on dashboard"
```

---

## Task 5: Final verification

### Step 1: Full type-check

```bash
pnpm -r typecheck
```
Expected: No errors across all packages

### Step 2: Lint check

```bash
pnpm lint
```
Expected: No lint warnings or errors

### Step 3: Manual smoke-test checklist

Start dev server with `pnpm dev` and verify:

- [ ] When a song is playing and skip is **available**: `⚡ Lucky Skip (1 remaining this week)` button is visible below vote controls in Now Playing panel
- [ ] Clicking Skip button shows the `SkipModal` dialog with correct text
- [ ] Clicking **Cancel** in the modal closes it without any action
- [ ] Clicking **Skip Song** in the modal triggers the mutation; the button becomes disabled while pending
- [ ] After skip succeeds: button changes to `Skip used this week` (disabled, grey)
- [ ] When **no song is playing**: the Now Playing panel shows "Nothing playing right now." — no skip button visible
- [ ] When skip is **already used**: `Skip used this week` button appears disabled/greyed immediately on load

### Step 4: Commit any final lint fixes

If `pnpm lint:fix` makes changes:
```bash
git add -A
git commit -m "chore: lint fixes for lucky skip UI"
```

---

## Acceptance Criteria Mapping

| Criterion | Task |
|---|---|
| Skip button visible when available | Task 4 |
| Confirmation dialog before using skip | Tasks 2, 3 |
| After skip: song to end of queue, button shows "used" | Task 4 (mutation + invalidation) |
| Resets to available the following Monday | Handled by existing server logic |
| Button hidden when no song playing (extension not connected) | Task 4 (`if (!song)` guard) |
| `pnpm -r typecheck` passes | Tasks 1–5 |
