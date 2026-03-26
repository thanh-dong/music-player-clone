# Video CDN Reconnect Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** When FFmpeg exits abnormally mid-playback (YouTube CDN URL expired or network drop), automatically re-extract CDN URLs and restart FFmpeg with `-ss` seeking to the current position — up to 3 retries.

**Architecture:** Add a `seekSeconds` parameter to `createVideoPipeline` that inserts `-ss` before FFmpeg's input args. In `handlePipelineExit`, detect premature exits (non-zero exit code + elapsed < 90% of duration) and retry with a seeked pipeline instead of killing the session. New constants go in shared. Retry count is tracked on the `VideoSession`.

**Tech Stack:** Bun runtime, FFmpeg CLI args, bun:sqlite, existing video-pipeline/video-streaming modules

---

### Task 1: Add shared constants

**Files:**
- Modify: `packages/shared/src/constants.ts`

**Step 1: Add constants**

Add these at the end of the video section (after `VIDEO_PREBUFFER_SEGMENT_COUNT`):

```typescript
/** Maximum CDN reconnect attempts before giving up */
export const VIDEO_CDN_RECONNECT_MAX_RETRIES = 3;

/** Seconds to seek backward from elapsed position on reconnect (keyframe safety margin) */
export const VIDEO_CDN_RECONNECT_SEEK_MARGIN_S = 5;

/** Fraction of song duration after which a non-zero exit is treated as "finished" (0.9 = 90%) */
export const VIDEO_CDN_NEAR_COMPLETE_THRESHOLD = 0.9;
```

**Step 2: Lint**

Run: `pnpm lint`
Expected: No new errors

**Step 3: Commit**

```bash
git add packages/shared/src/constants.ts
git commit -m "feat: add video CDN reconnect constants"
```

---

### Task 2: Add `seekSeconds` to `createVideoPipeline`

**Files:**
- Modify: `packages/server/src/lib/video-pipeline.ts`
- Test: `packages/server/src/lib/video-pipeline.test.ts`

**Step 1: Write the failing test**

Add to `packages/server/src/lib/video-pipeline.test.ts`:

```typescript
import {
  getFfmpegCodecArgs,
  getFfmpegInputArgs,
  getYtDlpAttempts,
  PreferredCodecUnavailableError,
  parseDirectStreamUrls,
  buildFfmpegArgs,
} from "./video-pipeline.js";

// ... existing tests ...

describe("buildFfmpegArgs", () => {
  const streams = {
    videoUrl: "https://cdn.example.com/v",
    audioUrl: "https://cdn.example.com/a",
    separateInputs: true as const,
  };

  it("omits -ss when seekSeconds is 0", () => {
    const args = buildFfmpegArgs(streams, "avc1", 0);
    expect(args.includes("-ss")).toBe(false);
    expect(args[0]).toBe("-hide_banner");
  });

  it("inserts -ss before input args when seekSeconds > 0", () => {
    const args = buildFfmpegArgs(streams, "avc1", 120);
    const ssIdx = args.indexOf("-ss");
    const iIdx = args.indexOf("-i");
    expect(ssIdx).toBeGreaterThan(-1);
    expect(args[ssIdx + 1]).toBe("120");
    expect(ssIdx).toBeLessThan(iIdx);
  });

  it("includes aac_adtstoasc bsf for avc1 codec family", () => {
    const args = buildFfmpegArgs(streams, "avc1", 0);
    expect(args).toContain("aac_adtstoasc");
  });

  it("excludes aac bsf for vp9 codec family", () => {
    const args = buildFfmpegArgs(streams, "vp9", 0);
    expect(args).not.toContain("aac_adtstoasc");
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm test:server`
Expected: FAIL — `buildFfmpegArgs` not exported

**Step 3: Extract `buildFfmpegArgs` and add `seekSeconds` to `createVideoPipeline`**

In `packages/server/src/lib/video-pipeline.ts`, extract the FFmpeg arg building into a testable function and add `seekSeconds` to the pipeline creator:

```typescript
export function buildFfmpegArgs(
  streams: DirectStreamUrls,
  codecFamily: VideoCodecFamily,
  seekSeconds: number,
): string[] {
  return [
    "-hide_banner",
    "-loglevel",
    "warning",
    "-re",
    ...(seekSeconds > 0 ? ["-ss", String(seekSeconds)] : []),
    ...getFfmpegInputArgs(streams),
    ...getFfmpegCodecArgs(),
    ...(codecFamily === "avc1" ? ["-bsf:a", "aac_adtstoasc"] : []),
    "-f",
    "mp4",
    "-movflags",
    "frag_keyframe+empty_moov+default_base_moof",
    "pipe:1",
  ];
}
```

Update `createVideoPipeline` signature:

```typescript
export async function createVideoPipeline(
  youtubeId: string,
  prefetchedStreams?: { streams: DirectStreamUrls; codecFamily: VideoCodecFamily },
  seekSeconds = 0,
): Promise<VideoPipeline> {
```

Replace the inline `ffmpegArgs` array with:

```typescript
  const ffmpegArgs = buildFfmpegArgs(streams, codecFamily, seekSeconds);
```

**Step 4: Run tests**

Run: `pnpm test:server`
Expected: All PASS

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 6: Commit**

```bash
git add packages/server/src/lib/video-pipeline.ts packages/server/src/lib/video-pipeline.test.ts
git commit -m "feat: add seekSeconds to createVideoPipeline with -ss FFmpeg arg"
```

---

### Task 3: Add `retryCount` to `VideoSession` and implement reconnect in `handlePipelineExit`

**Files:**
- Modify: `packages/server/src/lib/video-streaming.ts`

**Step 1: Add `retryCount` to the `VideoSession` interface**

```typescript
interface VideoSession {
  sessionId: string;
  youtubeId: string;
  pipeline: VideoPipeline;
  parser: Fmp4Parser;
  codecFamily: VideoCodecFamily;
  retryCount: number;
}
```

**Step 2: Set `retryCount: 0` in all places that create a session**

There are 4 places that set `activeSession = { ... }`:
- `enableKaraoke` (~line 113)
- `onSongChanged` prefetch-consumed path (~line 325)
- `onSongChanged` fresh pipeline path (~line 362)
- The new reconnect path (Task 3 Step 3)

Add `retryCount: 0` to the first three.

**Step 3: Rewrite `handlePipelineExit` for reconnect**

Replace the current `handlePipelineExit` with:

```typescript
import {
  VIDEO_CDN_RECONNECT_MAX_RETRIES,
  VIDEO_CDN_RECONNECT_SEEK_MARGIN_S,
  VIDEO_CDN_NEAR_COMPLETE_THRESHOLD,
} from "@music-player/shared";
import { extractDirectStreamUrls } from "./video-pipeline.js";
// (extractDirectStreamUrls is already imported via the existing import)

async function handlePipelineExit(pipeline: VideoPipeline, youtubeId: string): Promise<void> {
  const exitCode = await pipeline.exited;

  if (!isKaraokeModeActive() || activeSession?.youtubeId !== youtubeId) return;

  console.log(`[video-streaming] FFmpeg exited code=${exitCode} for ${youtubeId}`);

  // ── Non-zero exit: decide reconnect vs give up ──────────────────────
  if (exitCode !== 0) {
    const retryCount = activeSession?.retryCount ?? 0;
    const startedAt = lastVideoReadyPayload?.startedAt ?? 0;
    const elapsedS = startedAt > 0 ? (Date.now() - startedAt) / 1000 : 0;

    const durationRow = db
      .prepare("SELECT duration_seconds FROM songs WHERE youtube_id = ?1")
      .get(youtubeId) as { duration_seconds: number | null } | null;
    const durationS = durationRow?.duration_seconds ?? 0;

    // Near-complete: treat as finished (keyframe imprecision can cause non-zero exit near end)
    if (durationS > 0 && elapsedS >= durationS * VIDEO_CDN_NEAR_COMPLETE_THRESHOLD) {
      console.log(
        `[video-streaming] Near-complete exit (${Math.round(elapsedS)}s / ${durationS}s), treating as finished`,
      );
      // Fall through to the normal-exit auto-advance path below
    } else if (retryCount >= VIDEO_CDN_RECONNECT_MAX_RETRIES) {
      console.error(
        `[video-streaming] CDN reconnect exhausted (${retryCount}/${VIDEO_CDN_RECONNECT_MAX_RETRIES}), giving up`,
      );
      stopVideoSession();
      return;
    } else {
      // ── Reconnect ─────────────────────────────────────────────────
      void reconnectPipeline(youtubeId, elapsedS, retryCount);
      return;
    }
  }

  // ── Normal exit (or near-complete) — auto-advance ───────────────────
  const startedAt = lastVideoReadyPayload?.startedAt ?? 0;
  const durationRow = db
    .prepare("SELECT duration_seconds FROM songs WHERE youtube_id = ?1")
    .get(youtubeId) as { duration_seconds: number | null } | null;
  const durationMs = (durationRow?.duration_seconds ?? 0) * 1000;

  let advanceDelayMs: number;
  if (startedAt > 0 && durationMs > 0) {
    const expectedEndMs = startedAt + durationMs + VIDEO_ADVANCE_SAFETY_MS;
    advanceDelayMs = Math.max(0, expectedEndMs - Date.now());
  } else {
    advanceDelayMs = VIDEO_ADVANCE_FALLBACK_MS;
  }

  console.log(
    `[video-streaming] Waiting ${Math.round(advanceDelayMs / 1000)}s for clients to finish`,
  );
  activeSession = null;

  await Bun.sleep(advanceDelayMs);

  if (!isKaraokeModeActive()) return;

  if (videoFinishedCallback) {
    void videoFinishedCallback();
  } else {
    stopVideoSession();
  }
}
```

**Step 4: Add `reconnectPipeline` function**

Add below `handlePipelineExit`:

```typescript
/**
 * Re-extract CDN URLs and restart FFmpeg with -ss seeking to the current position.
 * Keeps the same video session (no new video:ready broadcast — clients stall briefly
 * then resume when new segments arrive via the existing HTTP stream).
 */
async function reconnectPipeline(
  youtubeId: string,
  elapsedS: number,
  previousRetryCount: number,
): Promise<void> {
  const retryNum = previousRetryCount + 1;
  const seekS = Math.max(0, Math.round(elapsedS - VIDEO_CDN_RECONNECT_SEEK_MARGIN_S));

  console.log(
    `[video-streaming] CDN reconnect attempt ${retryNum}/${VIDEO_CDN_RECONNECT_MAX_RETRIES} at position ${seekS}s for ${youtubeId}`,
  );

  // Clean up the dead pipeline but keep buffer intact for clients
  const oldSession = activeSession;
  activeSession = null;
  if (oldSession) {
    oldSession.pipeline.kill();
    oldSession.parser.reset();
  }

  try {
    const { streams, codecFamily } = await extractDirectStreamUrls(
      `https://www.youtube.com/watch?v=${youtubeId}`,
    );

    // Guard: song changed or karaoke disabled while yt-dlp was running
    if (!isKaraokeModeActive() || pendingYoutubeId !== youtubeId) {
      console.log(`[video-streaming] Reconnect aborted (context changed) for ${youtubeId}`);
      return;
    }

    const pipeline = await createVideoPipeline(
      youtubeId,
      { streams, codecFamily },
      seekS,
    );

    if (!isKaraokeModeActive() || pendingYoutubeId !== youtubeId) {
      pipeline.kill();
      return;
    }

    const parser = new Fmp4Parser();
    activeSession = {
      sessionId: pipeline.sessionId,
      youtubeId,
      pipeline,
      parser,
      codecFamily,
      retryCount: retryNum,
    };

    // Don't reset the video buffer — clients keep their existing data.
    // New segments will be pushed via broadcastToClients as they arrive.
    // The new init segment from the seeked pipeline will be pushed by
    // streamVideoSegments, and the SourceBuffer handles re-initialization.
    void streamVideoSegments(pipeline, youtubeId, parser);
  } catch (error) {
    console.error(
      `[video-streaming] Reconnect failed for ${youtubeId} (attempt ${retryNum}):`,
      error,
    );
    // If we still own this song, stop cleanly
    if (isKaraokeModeActive() && pendingYoutubeId === youtubeId) {
      stopVideoSession();
    }
  }
}
```

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors. Fix any Biome formatting issues with `pnpm lint:fix`.

**Step 6: Commit**

```bash
git add packages/server/src/lib/video-streaming.ts
git commit -m "feat: reconnect video pipeline on CDN disconnect with -ss seek"
```

---

### Task 4: Verify existing tests still pass + add reconnect test

**Files:**
- Test: `packages/server/src/lib/video-pipeline.test.ts` (already updated in Task 2)

**Step 1: Run all tests**

Run: `pnpm test`
Expected: All pass

**Step 2: Run type-check across all packages**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 3: Run lint**

Run: `pnpm lint`
Expected: No errors (or only pre-existing warnings)

**Step 4: Commit if any fixups needed**

```bash
git add -A
git commit -m "chore: fixups from CDN reconnect implementation"
```

---

### Task 5: Manual smoke test checklist

No code changes — just verification steps.

**Step 1: Start dev servers**

Run: `pnpm dev`

**Step 2: Enable karaoke, play a song**

- Open `https://127.0.0.1:3000` in browser
- Add a song, enable karaoke mode
- Verify video plays normally (first song baseline)

**Step 3: Verify server logs show reconnect-related code paths**

Check terminal for:
- `[video-streaming] FFmpeg exited code=` on song finish
- Confirm normal auto-advance still works (exit code 0 → advance)

**Step 4: Commit final state**

```bash
git add -A
git commit -m "feat: video CDN reconnect on disconnect (task 73)"
```
