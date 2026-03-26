# Task 73 — Video CDN Reconnect on Disconnect

**Phase:** 5 — Audio/Video Streaming
**Depends on:** —
**Blocks:** —
**Branch:** `feat/playlist1`

---

## Goal

When a karaoke video pipeline disconnects mid-playback (YouTube CDN URL expires or network interruption), automatically reconnect by re-extracting fresh CDN URLs and restarting FFmpeg with `-ss` seeking to the current playback position. Currently, any non-zero FFmpeg exit kills the session entirely, leaving karaoke idle. Long videos (1-2+ hours) are especially prone to CDN URL expiration.

---

## Server Changes

### `video-pipeline.ts`

- Add optional `seekSeconds?: number` parameter to `createVideoPipeline`.
- When provided, insert `-ss <seekSeconds>` before the `-i` input args in FFmpeg.
- `-ss` before `-i` = input-level seek (fast, keyframe-based with `-c copy`).

### `video-streaming.ts`

- Add `retryCount` to `VideoSession` interface.
- Modify `handlePipelineExit`:
  - On `exitCode !== 0`:
    - Calculate `elapsedSeconds = (Date.now() - startedAt) / 1000`.
    - Look up `duration_seconds` from DB.
    - If `elapsed >= duration * 0.9` → treat as finished, normal auto-advance.
    - If `retryCount >= 3` → give up, `stopVideoSession()`.
    - Otherwise → **reconnect**:
      1. Increment `retryCount`.
      2. Re-extract CDN URLs via `extractDirectStreamUrls`.
      3. Call `createVideoPipeline(youtubeId, { streams, codecFamily }, seekSeconds)` with `seekSeconds = elapsedSeconds - 5` (safety margin for keyframe alignment).
      4. Reset video buffer, push new init + segments to clients.
      5. Resume `streamVideoSegments` with the new pipeline.
      6. Log: `"CDN reconnect attempt N/3 at position Xs for <youtubeId>"`.

### No client changes required

The client's SourceBuffer handles the new init segment and overlapping timestamps (MSE deduplicates by timestamp in `segments` mode). Clients experience a brief 3-5s stall while reconnecting, then playback resumes.

---

## Acceptance Criteria

- [ ] `createVideoPipeline` accepts optional `seekSeconds` and passes `-ss` to FFmpeg
- [ ] Non-zero FFmpeg exit triggers reconnect instead of `stopVideoSession()` when elapsed < 90% of duration
- [ ] Reconnect re-extracts CDN URLs and restarts FFmpeg with `-ss` at correct position
- [ ] Retry capped at 3 attempts; gives up after that
- [ ] Near-completion exits (elapsed >= 90% duration) still auto-advance normally
- [ ] `retryCount` resets on each new song (new session)
- [ ] Server logs reconnect attempts with position and attempt number
- [ ] Existing tests still pass; new test covers reconnect path
