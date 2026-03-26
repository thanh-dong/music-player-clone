# Task 26 — YouTube Video Player in Now Playing Panel

**Phase:** UI Enhancement
**Depends on:** 10 (dashboard-ui), 11 (realtime-setup)
**Blocks:** —

---

## Goal

Replace the static thumbnail image in the Now Playing panel with a live embedded YouTube video player. The player autoplays the current top-voted song muted (required by browser autoplay policy), and shows a prominent "Click to unmute" overlay so users can enable audio with a single click. When the top-voted song changes (via real-time queue updates or polling), the player seamlessly loads the new video without a full iframe reload.

---

## UI: Now Playing Panel — Dashboard (`/`)

**Component:** `packages/web/src/components/YoutubePlayer.tsx` (new)

- Accepts `videoId: string` prop
- Renders `react-youtube` `<YouTube>` embed in a 16:9 aspect-ratio container
- `onReady`: calls `player.mute()` then `player.playVideo()`
- Shows unmute overlay (semi-transparent dark bar) with `🔇 Click to unmute` button while muted
- On unmute click: calls `player.unMute()`, hides overlay (local state only)
- `videoId` prop change triggers `useEffect` → `player.loadVideoById(newVideoId)` for seamless transition
- `onError`: falls back to rendering the thumbnail `<img>` (same as current behavior)

**Player params:**
- `autoplay=1`, `mute=1` (required for browser autoplay)
- `controls=1`, `rel=0`, `modestbranding=1`

**Modified:** `NowPlayingPanel` in `packages/web/src/routes/_app/index.tsx`
- Replace the `<img>` thumbnail with `<YoutubePlayer videoId={song.youtube_id} />`
- No-song fallback path unchanged

---

## Server Routes

No server changes required. `youtube_id` is already returned by `POST /playlist/now-playing`.

---

## Acceptance Criteria

- [ ] `react-youtube` installed in `@music-player/web`
- [ ] `YoutubePlayer` component created at `packages/web/src/components/YoutubePlayer.tsx`
- [ ] Player autoplays muted when page loads with an active song
- [ ] Unmute overlay is visible on initial load
- [ ] Clicking unmute button enables audio and hides the overlay
- [ ] When `now-playing` song changes, player switches to new video without full iframe reload
- [ ] If video fails to load (error), thumbnail image is shown as fallback
- [ ] If no song is playing, no player is rendered (existing empty state preserved)
- [ ] No TypeScript errors (`pnpm -r typecheck` passes)
- [ ] No lint errors (`pnpm lint` passes)
