# YouTube Video Player Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Replace the static thumbnail image in the Now Playing panel with a live embedded YouTube video player that autoplays muted and lets users unmute with a single click.

**Architecture:** A new `YoutubePlayer` React component wraps `react-youtube` and manages mute state and player instance via a ref. The `NowPlayingPanel` in the dashboard route swaps the `<img>` thumbnail for `<YoutubePlayer videoId={song.youtube_id} />`. When the `videoId` prop changes (from polling or real-time queue updates), a `useEffect` calls `player.loadVideoById()` for a seamless transition — no iframe reload.

**Tech Stack:** `react-youtube` (YouTube IFrame API wrapper), React `useRef`/`useState`/`useEffect`, Tailwind v4 for overlay styling.

---

### Task 1: Install react-youtube

**Files:**
- Modify: `packages/web/package.json`

**Step 1: Install the package**

Run from the monorepo root:
```bash
pnpm --filter @music-player/web add react-youtube
```

**Step 2: Verify installation**

Run:
```bash
pnpm --filter @music-player/web typecheck
```
Expected: No errors (react-youtube ships its own types via `@types/youtube` peer dep — pnpm will install it automatically).

If typecheck complains about missing types, install manually:
```bash
pnpm --filter @music-player/web add -D @types/youtube
```

**Step 3: Commit**

```bash
git add packages/web/package.json pnpm-lock.yaml
git commit -m "chore(web): install react-youtube"
```

---

### Task 2: Create the YoutubePlayer component

**Files:**
- Create: `packages/web/src/components/YoutubePlayer.tsx`

**Step 1: Understand what react-youtube gives you**

`react-youtube` exports a `<YouTube>` component. Key props:
- `videoId` — the 11-char YouTube ID (e.g. `"dQw4w9WgXcQ"`)
- `opts` — an object passed straight to the YouTube IFrame API, e.g.:
  ```ts
  { playerVars: { autoplay: 1, mute: 1, controls: 1, rel: 0, modestbranding: 1 } }
  ```
- `onReady` — fires with `event: { target: YouTubePlayer }` once the player is initialized. `event.target` is the player instance.
- `onError` — fires with `event: { data: number }` on playback error.
- `className` / `iframeClassName` — CSS classes for the wrapper div / iframe.

Player instance methods you'll use:
- `player.mute()` — mute
- `player.unMute()` — unmute
- `player.playVideo()` — start playing
- `player.loadVideoById(videoId: string)` — load a new video and play it (no iframe reload)

**Step 2: Write the component**

```typescript
// packages/web/src/components/YoutubePlayer.tsx
import YouTube from "react-youtube";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

interface YoutubePlayerProps {
  videoId: string;
  fallbackThumbnail: string;
}

export function YoutubePlayer({ videoId, fallbackThumbnail }: YoutubePlayerProps): ReactNode {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const playerRef = useRef<any>(null);
  const [isMuted, setIsMuted] = useState(true);
  const [hasError, setHasError] = useState(false);

  // When videoId changes, seamlessly load the new video (no iframe reload)
  useEffect(() => {
    if (playerRef.current) {
      playerRef.current.loadVideoById(videoId);
      // Reset mute state — new video starts muted per autoplay policy
      setIsMuted(true);
      setHasError(false);
    }
  }, [videoId]);

  function handleReady(event: { target: any }): void {
    playerRef.current = event.target;
    event.target.mute();
    event.target.playVideo();
  }

  function handleError(): void {
    setHasError(true);
  }

  function handleUnmute(): void {
    if (playerRef.current) {
      playerRef.current.unMute();
      setIsMuted(false);
    }
  }

  if (hasError) {
    return (
      <img
        src={fallbackThumbnail}
        alt="Now playing"
        className="h-[240px] w-full rounded-xl object-cover"
      />
    );
  }

  return (
    <div className="relative w-full overflow-hidden rounded-xl" style={{ aspectRatio: "16/9" }}>
      <YouTube
        videoId={videoId}
        opts={{
          width: "100%",
          height: "100%",
          playerVars: {
            autoplay: 1,
            mute: 1,
            controls: 1,
            rel: 0,
            modestbranding: 1,
          },
        }}
        onReady={handleReady}
        onError={handleError}
        iframeClassName="absolute inset-0 h-full w-full"
        className="h-full w-full"
      />

      {/* Unmute overlay — visible only while muted */}
      {isMuted && (
        <div className="absolute inset-x-0 bottom-0 flex items-center justify-center bg-black/60 py-3">
          <button
            type="button"
            onClick={handleUnmute}
            className="rounded-full bg-white/20 px-4 py-1.5 text-[13px] font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/30"
          >
            🔇 Click to unmute
          </button>
        </div>
      )}
    </div>
  );
}
```

**Note on the `any` type:** `react-youtube`'s player instance type (`YouTubePlayer`) can be imported as `import type { YouTubePlayer } from "react-youtube"` in newer versions. If available, prefer that over `any`. Check after installing:

```typescript
import type { YouTubePlayer } from "react-youtube";
// If this import resolves, replace `any` with `YouTubePlayer` in playerRef and event handler types
```

**Step 3: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```
Expected: No errors. If `YouTubePlayer` type isn't exported from `react-youtube`, keep `any` for the player ref (it's internal, not exported from this module).

**Step 4: Commit**

```bash
git add packages/web/src/components/YoutubePlayer.tsx
git commit -m "feat(web): add YoutubePlayer component with mute overlay"
```

---

### Task 3: Wire YoutubePlayer into NowPlayingPanel

**Files:**
- Modify: `packages/web/src/routes/_app/index.tsx`

**Step 1: Read the current NowPlayingPanel**

The component lives at line 216 of `packages/web/src/routes/_app/index.tsx`. The relevant section is the `{/* Artwork */}` block (around line 244–245):

```tsx
{/* Artwork */}
<img src={thumbnail} alt={song.title} className="h-[240px] w-full rounded-xl object-cover" />
```

And above it:
```typescript
const thumbnail =
  song.thumbnail_url ?? `https://img.youtube.com/vi/${song.youtube_id}/mqdefault.jpg`;
```

**Step 2: Make the change**

Add the import at the top of the file (with the other component imports, around line 7–11):

```typescript
import { YoutubePlayer } from "../../components/YoutubePlayer.js";
```

In `NowPlayingPanel`, replace the `thumbnail` const and `<img>` with the player:

```diff
-  const thumbnail =
-    song.thumbnail_url ?? `https://img.youtube.com/vi/${song.youtube_id}/mqdefault.jpg`;
-
   return (
     <div className="flex w-[380px] shrink-0 flex-col gap-5 rounded-xl bg-surface p-6">
       {/* NOW PLAYING label */}
       <div className="flex items-center gap-2">
         <span className="h-2 w-2 rounded-full bg-green-accent" />
         <span className="text-[11px] font-bold tracking-[1.5px] text-green-accent">
           NOW PLAYING
         </span>
       </div>

-      {/* Artwork */}
-      <img src={thumbnail} alt={song.title} className="h-[240px] w-full rounded-xl object-cover" />
+      {/* Video player */}
+      <YoutubePlayer
+        videoId={song.youtube_id}
+        fallbackThumbnail={
+          song.thumbnail_url ?? `https://img.youtube.com/vi/${song.youtube_id}/mqdefault.jpg`
+        }
+      />
```

**Full updated NowPlayingPanel function** (for reference, lines 216–269):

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

  return (
    <div className="flex w-[380px] shrink-0 flex-col gap-5 rounded-xl bg-surface p-6">
      {/* NOW PLAYING label */}
      <div className="flex items-center gap-2">
        <span className="h-2 w-2 rounded-full bg-green-accent" />
        <span className="text-[11px] font-bold tracking-[1.5px] text-green-accent">
          NOW PLAYING
        </span>
      </div>

      {/* Video player */}
      <YoutubePlayer
        videoId={song.youtube_id}
        fallbackThumbnail={
          song.thumbnail_url ?? `https://img.youtube.com/vi/${song.youtube_id}/mqdefault.jpg`
        }
      />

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

**Step 3: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```
Expected: No errors.

**Step 4: Commit**

```bash
git add packages/web/src/routes/_app/index.tsx
git commit -m "feat(web): replace thumbnail with YoutubePlayer in NowPlayingPanel"
```

---

### Task 4: Manual smoke test

**Step 1: Start the dev servers**

```bash
pnpm dev
```

Open `http://localhost:3000` in a browser.

**Step 2: Verify each acceptance criterion**

- [ ] The Now Playing panel shows a YouTube video (not a thumbnail image) when a song is active
- [ ] The video autoplays muted immediately on page load
- [ ] The `🔇 Click to unmute` overlay appears at the bottom of the video
- [ ] Clicking the overlay button unmutes the audio and hides the overlay
- [ ] YouTube's built-in controls are visible (play/pause, volume, fullscreen)
- [ ] The player fits within the `w-[380px]` panel without overflow
- [ ] When no song is playing, the "Nothing playing right now." message still shows (no player rendered)

**Step 3: Test song switching (optional but recommended)**

If you can trigger a queue change (vote on another song or use the admin panel to reorder), confirm the player switches to the new video without the whole iframe reloading (no flash/blank frame — the video transitions directly).

**Step 4: Test error fallback**

To test the error path, temporarily change `videoId` to an invalid ID like `"INVALID_VIDEO_ID"`. The component should fall back to showing the thumbnail `<img>`. Revert after testing.

---

### Task 5: Final validation

**Step 1: Full type-check and lint pass**

```bash
pnpm -r typecheck
pnpm lint
```
Expected: Zero errors, zero warnings.

**Step 2: Verify no regressions**

Check the following pages still work normally (no console errors):
- `/` — Dashboard (now playing + up next)
- `/playlist` — Full queue
- `/add` — Add song
- `/voting` — Vote on songs

**Step 3: Final commit if any cleanup needed**

If any small fixups were made during testing:
```bash
git add -p   # stage only relevant changes
git commit -m "fix(web): polish YoutubePlayer integration"
```
