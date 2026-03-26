# Task 36 — No Preemption of Playing Song

## Goal

Change queue advancement behavior so that a higher-voted song never interrupts a currently-playing song. The current song must finish naturally before the next top-ranked song starts.

## Current Behavior

`checkNowPlaying()` is called after every vote toggle and after every song addition. If the top-ranked song has changed (different ID from `now_playing_id`), it immediately stops the active audio stream and starts the new song — preempting whatever is currently playing.

## Desired Behavior

If audio is currently streaming, `checkNowPlaying()` should do nothing and return early. The queue ranking still updates in real-time (clients see reordering), but the audio does not switch until the current song ends naturally.

When the song ends (`handleAudioFinished()`), `checkNowPlaying()` is called as usual and starts whatever is #1 at that moment.

Admin skip routes (`POST /queue/skip`, `POST /queue/reset`) are unaffected — they call `stopAudio()` before `checkNowPlaying()`, so `isAudioPlaying()` returns `false` and the new song starts immediately as intended.

## Approach

Add a single guard in `checkNowPlaying()` using the existing `isAudioPlaying()` helper from `stream-session.ts`.

## Implementation

### 1. `packages/server/src/lib/now-playing.ts`

Add `isAudioPlaying` import and early-return guard:

```ts
import { isAudioPlaying, playAudio } from "./stream-session.js";

export async function checkNowPlaying(
  poster: (text: string) => Promise<void> = postToMusic,
): Promise<void> {
  // Don't preempt a currently-playing song — wait for natural completion
  if (isAudioPlaying()) return;

  const ranked = getRankedSongs();
  // ... rest unchanged
}
```

### 2. `packages/server/src/lib/now-playing.test.ts`

Add a test case: when `isAudioPlaying()` returns `true`, `checkNowPlaying()` should not call `broadcastNowPlayingChanged` or `playAudio`, even if the top-ranked song has changed.

## Files to Change

| File | Change |
|---|---|
| `packages/server/src/lib/now-playing.ts` | Import `isAudioPlaying`, add early-return guard |
| `packages/server/src/lib/now-playing.test.ts` | Add test for preemption guard |

## Success Criteria

- Voting a song to #1 while another song is playing does NOT interrupt playback
- Adding a new song while another song is playing does NOT interrupt playback
- Admin skip still works (stops current, starts next immediately)
- Queue ranking still updates in real-time for clients during playback
- When the current song ends, the top-ranked song at that moment starts playing
- All existing tests pass
- New test covers the `isAudioPlaying() → return` guard
