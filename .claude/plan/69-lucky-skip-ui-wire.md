# Lucky Skip UI Wire-Up Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Wire the existing `LuckySkipButton` component into the `NowPlayingBar` so users can actually use the Lucky Skip feature from the UI.

**Architecture:** `NowPlayingBarWrapper` in `_app.tsx` fetches skip status and owns the skip mutation. It passes `skipUsed`, `onSkip`, and `isSkipPending` down to `NowPlayingBar` as new props. `NowPlayingBar` renders `LuckySkipButton` in two spots: the desktop right-section (icon-only, between mute-til-next and volume) and the fullscreen player overlay (pill style, below mute-til-next).

**Tech Stack:** React 19, TanStack Query (`useQuery`/`useMutation`), TanStack Start (`createServerFn`), Tailwind v4, TypeScript strict

---

## Context: What Already Exists

Before touching any file, understand what's already built:

- **`packages/web/src/components/LuckySkipButton.tsx`** — the button component. Props: `{ songId: number, skipUsed: boolean, onSkip: (songId: number) => void, isPending: boolean }`. Two states: available (orange Zap button, opens SkipModal) and used (disabled muted text).
- **`packages/web/src/components/SkipModal.tsx`** — confirmation dialog. Already used internally by `LuckySkipButton`.
- **`packages/web/src/lib/skips.ts`** — two server functions: `fetchSkipStatus()` (returns `{ used: boolean, iso_week: string }`) and `submitLuckySkip({ data: { song_id } })` (returns `{ success: true, skips_remaining: 0 }`).
- **`packages/web/src/routes/_app.tsx`** — `NowPlayingBarWrapper` renders `<NowPlayingBar>`. This is where the query and mutation need to be added.
- **`packages/web/src/components/NowPlayingBar.tsx`** — the bar component. `NowPlayingBarProps` needs three new props. Button goes in two JSX locations.

**The bug:** None of the above are connected. `LuckySkipButton` was built but never imported or rendered anywhere.

---

### Task 1: Add Props to `NowPlayingBarProps` and Destructure Them

**Files:**
- Modify: `packages/web/src/components/NowPlayingBar.tsx`

This is a pure TypeScript change — no rendering yet. Add the three new props to the interface and destructure them in the function signature so TypeScript catches all call-sites.

**Step 1: Read the current props interface**

Open `packages/web/src/components/NowPlayingBar.tsx` and find `interface NowPlayingBarProps` (around line 34). It currently ends with `user: { ... } | null;`.

**Step 2: Add three new props to the interface**

Add these three lines inside `NowPlayingBarProps`, after the `user` field:

```typescript
  skipUsed: boolean;
  onSkip: (songId: number) => void;
  isSkipPending: boolean;
```

**Step 3: Destructure the new props in the function signature**

Find the `export function NowPlayingBar({` signature (around line 73). Add the three new props to the destructured parameter list, after `user`:

```typescript
  skipUsed,
  onSkip,
  isSkipPending,
```

**Step 4: Type-check to confirm the call-site in `_app.tsx` now errors**

```bash
pnpm -r typecheck
```

Expected: TypeScript error in `packages/web/src/routes/_app.tsx` — "Property 'skipUsed' is missing in type..." This confirms the props are wired correctly at the type level. We'll fix this in Task 2.

---

### Task 2: Add Skip Query and Mutation to `NowPlayingBarWrapper`

**Files:**
- Modify: `packages/web/src/routes/_app.tsx`

**Step 1: Add the imports for skip server functions**

Find the existing import block at the top of `_app.tsx`. After the line that imports from `"../lib/playlist.js"`, add:

```typescript
import { fetchSkipStatus, submitLuckySkip } from "../lib/skips.js";
```

**Step 2: Add the skip status query inside `NowPlayingBarWrapper`**

Find the `function NowPlayingBarWrapper()` function body. After the existing `const { data: playlist } = useQuery(...)` block (around line 209), add:

```typescript
  const { data: skipStatus } = useQuery({
    queryKey: ["skip-status"],
    queryFn: () => fetchSkipStatus(),
    staleTime: REALTIME_POLL_INTERVAL_MS,
  });
```

**Step 3: Add the skip mutation inside `NowPlayingBarWrapper`**

After the `songUnmuteMutation` block (around line 265), add:

```typescript
  const skipMutation = useMutation({
    mutationFn: (songId: number) => submitLuckySkip({ data: { song_id: songId } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["now-playing"] });
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
      queryClient.invalidateQueries({ queryKey: ["skip-status"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
  });
```

**Step 4: Pass the three new props to `<NowPlayingBar>`**

Find the `<NowPlayingBar` JSX block in `NowPlayingBarWrapper` (around line 314). After the `isSongSwitchPending={switchSongMutation.isPending}` prop, add:

```typescript
        skipUsed={skipStatus?.used ?? false}
        onSkip={(songId) => skipMutation.mutate(songId)}
        isSkipPending={skipMutation.isPending}
```

**Step 5: Type-check — the previous error should now be resolved**

```bash
pnpm -r typecheck
```

Expected: No errors.

**Step 6: Commit**

```bash
git add packages/web/src/routes/_app.tsx packages/web/src/components/NowPlayingBar.tsx
git commit -m "feat(lucky-skip): add props and wire skip query/mutation into NowPlayingBarWrapper"
```

---

### Task 3: Render `LuckySkipButton` in the Desktop Bar Right Section

**Files:**
- Modify: `packages/web/src/components/NowPlayingBar.tsx`

The desktop right section is the `<div className="flex min-w-(--spacing-song-info-width) items-center justify-end gap-4">` block (around line 596). It currently ends with `<BellOff>` button then `<VolumeControl>`.

**Step 1: Add the import for `LuckySkipButton`**

At the top of `NowPlayingBar.tsx`, find the local component imports. Add:

```typescript
import { LuckySkipButton } from "./LuckySkipButton.js";
```

**Step 2: Insert `LuckySkipButton` between `BellOff` button and `VolumeControl`**

Find the `<VolumeControl` JSX (around line 655). Insert this block immediately before it:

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

**Important layout note:** The existing `LuckySkipButton` renders a `w-full` button by default. In the desktop bar, that will stretch the right section. We need it to be compact (icon-only or small). The task design spec says it should be a compact icon-button — **but the existing `LuckySkipButton` already has its own internal width classes (`w-full`)**. To keep the component simple and not modify it, wrap the `LuckySkipButton` in a `<div className="shrink-0">` so it takes natural width:

```tsx
            {song && (
              <div className="shrink-0">
                <LuckySkipButton
                  songId={song.id}
                  skipUsed={skipUsed}
                  onSkip={onSkip}
                  isPending={isSkipPending}
                />
              </div>
            )}
```

**Step 3: Lint and type-check**

```bash
pnpm lint && pnpm -r typecheck
```

Expected: No errors. If Biome flags import ordering, run `pnpm lint:fix` to auto-fix.

**Step 4: Commit**

```bash
git add packages/web/src/components/NowPlayingBar.tsx
git commit -m "feat(lucky-skip): render LuckySkipButton in desktop NowPlayingBar right section"
```

---

### Task 4: Render `LuckySkipButton` in the Fullscreen Player Overlay

**Files:**
- Modify: `packages/web/src/components/NowPlayingBar.tsx`

The fullscreen player is the `<div className="fixed inset-0 z-[60]...">` block starting around line 760. Inside it, the controls section (the `<>` branch — not the flagged/muted takeover) ends with the mute-til-next pill button block (around line 904–919).

**Step 1: Find the correct insertion point**

Look for this JSX in the fullscreen player (the mute-til-next pill button, inside the `<>` branch):

```tsx
                  <button
                    type="button"
                    onClick={toggleMuteUntilNext}
                    disabled={!song || isIdle}
                    className={`flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                      muteUntilNext
                        ? "bg-yellow-accent/20 text-yellow-accent"
                        : "bg-surface-elevated text-text-muted hover:bg-surface-hover"
                    }`}
                    ...
                  >
                    <BellOff size={12} />
                    {muteUntilNext ? "Muted til next song" : "Mute til next song"}
                  </button>
```

**Step 2: Insert `LuckySkipButton` after the mute-til-next pill button**

Immediately after the closing `</button>` of the mute-til-next pill (still inside `<div className="flex w-full max-w-72 flex-col items-center gap-3">`), add:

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

No wrapper `<div>` needed here — the parent already has `flex-col items-center` so `w-full` on `LuckySkipButton` will fill the 288px max-width container naturally.

**Step 3: Lint and type-check**

```bash
pnpm lint && pnpm -r typecheck
```

Expected: No errors.

**Step 4: Commit**

```bash
git add packages/web/src/components/NowPlayingBar.tsx
git commit -m "feat(lucky-skip): render LuckySkipButton in fullscreen player overlay"
```

---

### Task 5: Manual Smoke Test

There are no automated tests to write for this change (pure prop-passing and rendering). Verify manually:

**Step 1: Start both dev servers**

```bash
pnpm dev
```

Open `https://127.0.0.1:3000` in a browser (accept the self-signed cert warning).

**Step 2: Log in and navigate to the dashboard**

Make sure you're logged in. Go to the main dashboard (`/`).

**Step 3: Check desktop bar when a song is playing**

When a song is in the now-playing state, the desktop bottom bar should show the Lucky Skip button between the BellOff icon and the volume slider. It should be orange with a Zap icon and say "Lucky Skip (1 remaining this week)".

**Step 4: Check fullscreen player**

On mobile or by tapping the thumbnail in the desktop bar, open the fullscreen player. The Lucky Skip pill button should appear below the "Mute til next song" pill.

**Step 5: Confirm the SkipModal opens**

Click the Lucky Skip button (available state). The `SkipModal` confirmation dialog should appear with "Use your Lucky Skip?" text and Cancel/Skip Song buttons.

**Step 6: Check used state**

After confirming, the button should update to show "Skip used this week" (disabled, muted gray).

**Step 7: Check when no song is playing**

When nothing is playing (standby state), the Lucky Skip button should not appear in the desktop bar or fullscreen player.

**Step 8: Final lint and typecheck**

```bash
pnpm lint && pnpm -r typecheck
```

Expected: No errors.

---

## Acceptance Criteria Checklist

- [ ] `LuckySkipButton` renders in the desktop NowPlayingBar right section when a song is playing
- [ ] `LuckySkipButton` renders in the fullscreen player overlay when a song is playing
- [ ] Button shows "Lucky Skip (1 remaining)" with orange color when skip not yet used this week
- [ ] Button shows "Skip used this week" (disabled, muted) when skip already used
- [ ] Clicking the available button opens `SkipModal` confirmation
- [ ] Confirming the modal triggers `submitLuckySkip` mutation
- [ ] After successful skip, `["skip-status"]`, `["now-playing"]`, `["playlist-today"]`, and `["dashboard-stats"]` queries are invalidated
- [ ] Skip button is hidden/absent when no song is currently playing
- [ ] `pnpm lint` passes with no errors
- [ ] `pnpm -r typecheck` passes with no errors
