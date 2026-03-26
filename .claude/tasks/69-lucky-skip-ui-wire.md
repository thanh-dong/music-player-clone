# Task 69 — Wire Lucky Skip Button into NowPlayingBar UI

**Phase:** 6 — Polish & Fixes
**Depends on:** 23 (lucky-skip-ui), 16 (lucky-skip-model)
**Branch:** `fix/69-lucky-skip-ui-wire`

---

## Goal

The `LuckySkipButton` component and all backend plumbing (`/internal/skips/use`, `/internal/skips/status`, server functions `fetchSkipStatus`/`submitLuckySkip`) are fully implemented but never rendered in the UI. This task wires the existing pieces together by:

1. Adding a `["skip-status"]` query and `submitLuckySkip` mutation inside `NowPlayingBarWrapper` in `_app.tsx`
2. Passing `skipUsed` and `onSkip` props through to `NowPlayingBar`
3. Rendering `LuckySkipButton` in two places inside `NowPlayingBar`:
   - **Desktop bar**: compact icon-button (Zap icon, 28×28) between the mute-til-next `BellOff` button and the `VolumeControl`, shown only when a song is active
   - **Fullscreen player**: small pill button below the mute-til-next pill, shown only when a song is playing and not in the flagged/muted-takeover state

No server, database, or existing component changes are needed.

---

## UI: NowPlayingBar — Desktop Right Section

Insert between `BellOff` (mute-til-next) and `VolumeControl`:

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

Rendered as a compact icon-only button matching `BellOff` style (28×28, rounded, `text-text-muted hover:text-text-primary`, orange when available via the existing component's internal styling).

## UI: NowPlayingBar — Fullscreen Player

Inside the `<>` branch (not the flagged/muted takeover branch), after the mute-til-next pill button:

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

---

## Props Changes

### `NowPlayingBarProps` (add):
```typescript
skipUsed: boolean;
onSkip: (songId: number) => void;
isSkipPending: boolean;
```

### `NowPlayingBarWrapper` (add):
```typescript
const { data: skipStatus } = useQuery({
  queryKey: ["skip-status"],
  queryFn: () => fetchSkipStatus(),
  staleTime: REALTIME_POLL_INTERVAL_MS,
});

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

Pass to `NowPlayingBar`:
```typescript
skipUsed={skipStatus?.used ?? false}
onSkip={(songId) => skipMutation.mutate(songId)}
isSkipPending={skipMutation.isPending}
```

---

## Acceptance Criteria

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
