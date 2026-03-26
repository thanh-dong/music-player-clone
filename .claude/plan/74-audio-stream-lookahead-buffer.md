# Audio Stream Lookahead Buffer Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Replace FFmpeg's `-re` real-time pacing with a server-side 60-second lookahead throttle so the browser can build a meaningful audio buffer and survive network jitter without mid-song audio breaks.

**Architecture:** Remove `-re` from FFmpeg args so it outputs as fast as possible. Add a byte-counting throttle in the `streamAudioChunks` loop that sleeps when output is more than 60 seconds ahead of wall-clock time. FFmpeg naturally backpressures when its stdout pipe fills, so no data is lost during sleep. Short songs (< 60s) finish before the throttle ever activates.

**Tech Stack:** Bun runtime (server), `@music-player/shared` constants, FFmpeg subprocess stdout streaming

---

### Task 1: Add `AUDIO_LOOKAHEAD_BUDGET_S` constant

**Files:**
- Modify: `packages/shared/src/constants.ts:129` (after `FFMPEG_GRACE_PERIOD_MS`)

**Step 1: Add the constant**

Insert after the `FFMPEG_GRACE_PERIOD_MS` line (line 129):

```typescript
/**
 * Maximum seconds of audio the server may send ahead of real-time.
 * Removing FFmpeg's -re flag lets it transcode faster than 1×. This
 * budget caps how far ahead it can get, bounding memory to
 * ~(budget × bitrate / 8) bytes (~1.2 MB at 60 s / 160 kbps).
 * Short songs that finish before the budget is reached are unaffected.
 */
export const AUDIO_LOOKAHEAD_BUDGET_S = 60;
```

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/shared/src/constants.ts
git commit -m "feat: add AUDIO_LOOKAHEAD_BUDGET_S constant (60s)"
```

---

### Task 2: Remove `-re` flag from FFmpeg pipeline

**Files:**
- Modify: `packages/server/src/lib/ffmpeg-pipeline.ts:78-81`

**Step 1: Remove the `-re` flag and its comment**

In `packages/server/src/lib/ffmpeg-pipeline.ts`, remove these two lines (lines 80-81):

```typescript
    // Real-time output pacing (keeps auto-advance timing accurate)
    "-re",
```

The surrounding code should flow directly from the `"-analyzeduration", "0",` block into the `// Input` section with the `-ss` / `-i` args.

**Step 2: Update the JSDoc comment**

The function's JSDoc (line 27-35) says "outputs Ogg Opus audio to stdout in real-time". Update it to remove the "in real-time" reference:

Replace:
```typescript
/**
 * Spawn an FFmpeg process that reads from a YouTube CDN stream URL
 * and outputs Ogg Opus audio to stdout in real-time.
```

With:
```typescript
/**
 * Spawn an FFmpeg process that reads from a YouTube CDN stream URL
 * and outputs audio to stdout as fast as it can transcode.
 * The caller (streamAudioChunks) applies a lookahead throttle to
 * prevent unbounded buffering for long content.
```

**Step 3: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 4: Commit**

```bash
git add packages/server/src/lib/ffmpeg-pipeline.ts
git commit -m "fix: remove -re flag from FFmpeg to allow client buffering"
```

---

### Task 3: Add lookahead throttle to `streamAudioChunks`

**Files:**
- Modify: `packages/server/src/lib/audio-streaming.ts`

This is the core change. The throttle goes inside the existing `for await` loop in `streamAudioChunks`.

**Step 1: Add the import**

At the top of `audio-streaming.ts`, add `AUDIO_LOOKAHEAD_BUDGET_S` and `AUDIO_STREAM_BITRATE` to the imports from `@music-player/shared`:

Replace:
```typescript
import type { AudioStreamInfo } from "@music-player/shared";
import { FFMPEG_MAX_RETRIES } from "@music-player/shared";
```

With:
```typescript
import type { AudioStreamInfo } from "@music-player/shared";
import { AUDIO_LOOKAHEAD_BUDGET_S, AUDIO_STREAM_BITRATE, FFMPEG_MAX_RETRIES } from "@music-player/shared";
```

**Step 2: Add a sleep helper**

Add this helper function before `streamAudioChunks`:

```typescript
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
```

**Step 3: Add the throttle inside the `for await` loop**

Replace the entire `streamAudioChunks` function body (the `try` block, lines 39-59) with the throttled version. The key additions are:
- `bytesSent` counter before the loop
- `loopStartTime` timestamp before the loop
- Throttle check after each `pushAudioChunk` call

Replace:
```typescript
  try {
    for await (const value of pipeline.stdout) {
      // Only broadcast if this is still the active session
      const session = callbacks.getActiveSession();
      if (!session || session.requestId !== requestId || session.youtubeId !== youtubeId) {
        break;
      }

      const { prebufferReady } = pushAudioChunk(value);

      // When server-side prebuffer completes, re-broadcast AUDIO_READY
      // with the startedAt timestamp so clients know the playback origin.
      if (prebufferReady) {
        const startedAt = getStreamStartedAt();
        const logicalStartedAt =
          startedAt !== null ? Math.max(0, startedAt - seekSeconds * 1000) : null;
        broadcastAudioReady({ ...info, startedAt: logicalStartedAt });

        void callbacks.refreshAutoAdvancePrefetchFromDb(youtubeId, requestId);
      }
    }
  } catch (error) {
    console.error(`[stream] Error reading FFmpeg stdout for ${youtubeId}:`, error);
  }
```

With:
```typescript
  const bytesPerSecond = (process.env.AUDIO_STREAM_BITRATE
    ? parseInt(process.env.AUDIO_STREAM_BITRATE, 10)
    : AUDIO_STREAM_BITRATE) / 8;
  let bytesSent = 0;
  const loopStartTime = Date.now();

  try {
    for await (const value of pipeline.stdout) {
      // Only broadcast if this is still the active session
      const session = callbacks.getActiveSession();
      if (!session || session.requestId !== requestId || session.youtubeId !== youtubeId) {
        break;
      }

      const { prebufferReady } = pushAudioChunk(value);
      bytesSent += value.byteLength;

      // When server-side prebuffer completes, re-broadcast AUDIO_READY
      // with the startedAt timestamp so clients know the playback origin.
      if (prebufferReady) {
        const startedAt = getStreamStartedAt();
        const logicalStartedAt =
          startedAt !== null ? Math.max(0, startedAt - seekSeconds * 1000) : null;
        broadcastAudioReady({ ...info, startedAt: logicalStartedAt });

        void callbacks.refreshAutoAdvancePrefetchFromDb(youtubeId, requestId);
      }

      // Lookahead throttle: sleep when output is too far ahead of real-time.
      // This lets the client build a buffer (up to AUDIO_LOOKAHEAD_BUDGET_S)
      // without unbounded memory growth on long content.
      const audioSecondsSent = bytesSent / bytesPerSecond;
      const wallSecondsElapsed = (Date.now() - loopStartTime) / 1000;
      const aheadSeconds = audioSecondsSent - wallSecondsElapsed;

      if (aheadSeconds > AUDIO_LOOKAHEAD_BUDGET_S) {
        const sleepMs = (aheadSeconds - AUDIO_LOOKAHEAD_BUDGET_S) * 1000;
        await sleep(sleepMs);
      }
    }
  } catch (error) {
    console.error(`[stream] Error reading FFmpeg stdout for ${youtubeId}:`, error);
  }
```

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 5: Run existing server tests**

Run: `pnpm test:server`
Expected: All tests pass (the stream-session tests mock `streamAudioChunks`, so they are unaffected)

**Step 6: Run existing web tests**

Run: `pnpm test:web`
Expected: All tests pass (client-side is unchanged)

**Step 7: Commit**

```bash
git add packages/server/src/lib/audio-streaming.ts
git commit -m "fix: add 60s lookahead throttle to audio stream to prevent mid-song breaks

Remove real-time pacing (-re) and replace with a server-side byte-counting
throttle that lets FFmpeg run up to 60 seconds ahead of wall-clock time.
This gives the browser's native audio element a meaningful buffer cushion
to absorb network jitter between YouTube CDN → VPS → client.

Short songs (<60s) are unaffected — the throttle never activates.
Long content stays bounded at ~1.2MB of lookahead buffer."
```

---

### Task 4: Manual verification

This task cannot be automated — it requires playing audio on the VPS deployment.

**Step 1: Deploy to VPS**

Push the branch and deploy to the VPS environment.

**Step 2: Play a normal-length song (3-5 min)**

- Open the app in a browser
- Click "Listen" on a queued song
- Let it play through entirely
- Verify: no mid-song audio gaps or stutters
- Verify: progress bar advances smoothly
- Verify: song finishes and auto-advances normally

**Step 3: Play a short song (< 30s)**

- Queue a short clip
- Verify: it starts quickly (no extra startup delay)
- Verify: it plays through without issues

**Step 4: Test with simulated jitter (optional)**

- Use browser DevTools → Network → throttle to "Slow 3G" or add latency
- Play a song and verify the buffer cushion absorbs the jitter
- Audio should keep playing for up to ~60 seconds even with network stalls

---
