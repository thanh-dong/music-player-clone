# Replay Mode Auto-Next Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** When a video ends in replay mode, automatically advance to the next song in vote order with continuous looping. Also transition back to normal mode if new active songs appear during replay.

**Architecture:** Client-side only change in the dashboard page. When `onEnded` fires in replay mode, refetch the playlist to detect if replay mode is still active. If yes, call the existing `skipReplaySong` server function and update `replayOverride` state. If no (active songs exist), clear override and let normal mode resume.

**Tech Stack:** React 19, TanStack Query, TanStack Start server functions

---

### Task 1: Add `skipReplaySong` import and new mutation

**Files:**
- Modify: `packages/web/src/routes/_app/index.tsx:10-16` (import line), `packages/web/src/routes/_app/index.tsx:122-128` (after markPlayedMutation)

**Step 1: Add `skipReplaySong` to the import**

In `packages/web/src/routes/_app/index.tsx`, update the import from `../../lib/playlist.js` to include `skipReplaySong`:

```typescript
import {
  fetchDashboardStats,
  fetchNowPlaying,
  fetchTodayPlaylist,
  markSongPlayed,
  reportUnplayable,
  skipReplaySong,
} from "../../lib/playlist.js";
```

**Step 2: Add `skipReplayMutation` after `markPlayedMutation`**

After the `markPlayedMutation` block (line 128), add:

```typescript
  const skipReplayMutation = useMutation({
    mutationFn: (songId: number) =>
      skipReplaySong({ data: { current_song_id: songId } }),
    onSuccess: (nextSong) => {
      if (nextSong) {
        setReplayOverride(nextSong);
      }
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
    },
  });
```

**Step 3: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 4: Commit**

```bash
git add packages/web/src/routes/_app/index.tsx
git commit -m "feat: add skipReplayMutation to dashboard page"
```

---

### Task 2: Wire up video end handler to use replay skip logic

**Files:**
- Modify: `packages/web/src/routes/_app/index.tsx:1-7` (add `useCallback` import), `packages/web/src/routes/_app/index.tsx:138-140` (after displaySong), `packages/web/src/routes/_app/index.tsx:162` (onMarkPlayed prop)

**Step 1: Add `useCallback` to the React import**

Update line 7:

```typescript
import { useCallback, useState } from "react";
```

**Step 2: Add `handleVideoEnded` callback**

After the `displaySong` line (line 140) and before the `return (` on line 142, add:

```typescript
  const handleVideoEnded = useCallback(
    async (songId: number) => {
      if (!isReplay) {
        markPlayedMutation.mutate(songId);
        return;
      }

      // Refetch playlist to check if replay mode is still active
      // (a new active song may have been added during playback)
      const freshPlaylist = await queryClient.fetchQuery({
        queryKey: ["playlist-today"],
        queryFn: () => fetchTodayPlaylist(),
      });

      if (!freshPlaylist.is_replay) {
        // Active songs exist — transition back to normal mode
        setReplayOverride(null);
        queryClient.invalidateQueries({ queryKey: ["now-playing"] });
        return;
      }

      // Still in replay mode — advance to next replay song
      skipReplayMutation.mutate(songId);
    },
    [isReplay, markPlayedMutation, skipReplayMutation, queryClient],
  );
```

**Step 3: Update the `onMarkPlayed` prop to use `handleVideoEnded`**

In the `NowPlayingPanel` JSX (around line 162), change:

```typescript
          onMarkPlayed={(id) => markPlayedMutation.mutate(id)}
```

to:

```typescript
          onMarkPlayed={(id) => handleVideoEnded(id)}
```

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 5: Commit**

```bash
git add packages/web/src/routes/_app/index.tsx
git commit -m "feat: wire replay auto-next on video end"
```

---

### Task 3: Manual verification

**Files:** None (testing only)

**Step 1: Start both servers**

Run: `pnpm dev`
Expected: Both servers start on ports 3000 and 3001

**Step 2: Test normal mode auto-advance (regression)**

1. Add a song and let it play through to the end
2. Verify the next song in the queue starts automatically
3. Verify points are awarded to the submitter

**Step 3: Test replay mode auto-next**

1. Wait until all songs are played (or mark them all as played via admin)
2. Verify the dashboard shows replay mode indicators (orange Replay badges)
3. Let the current replay song finish playing
4. Verify the player automatically advances to the next song in vote order
5. Let the last replay song finish — verify it wraps back to the first

**Step 4: Test transition from replay to normal mode**

1. While in replay mode with a song playing, have another user add a new song
2. Let the current replay song finish
3. Verify the player switches to the new active song (normal mode)
4. Verify the replay indicators disappear

**Step 5: Commit (if any adjustments were needed)**

```bash
git add -u
git commit -m "fix: adjustments from manual replay auto-next testing"
```
