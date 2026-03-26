# Fix: Audio Stream Stress Test — 100% Failure Rate

## Bug Description
The audio-stream-stress k6 load test reports 100% failure (7,585/7,585 requests failed, 22,755 failed checks). All requests timeout at exactly 30s with no data received.

## Root Causes

1. **No song was playing**: The test prerequisite ("start playback via admin controls") was not met. With no active FFmpeg pipeline, the `/audio/stream` endpoint creates a ReadableStream that hangs forever — no chunks are pushed, k6 times out.

2. **k6 HTTP module incompatible with infinite streams**: `http.get()` blocks until the response body completes or timeout fires. An audio stream never completes, so k6 always times out. On timeout, k6 returns `status: 0`, causing all checks to fail — even if the server sent 200 + headers immediately.

3. **Content-Type mismatch**: Server returns `application/octet-stream` (audio.ts:33), test checks for `audio/ogg` (audio-stream-stress.js:71). Even with a working stream, this check would fail.

## Fix Tasks

### Task 1: Fix server Content-Type to `audio/ogg`
- **File**: `packages/server/src/routes/audio.ts`
- **Change**: `application/octet-stream` → `audio/ogg`
- **Why**: The stream IS Ogg Opus data. Correct MIME type fixes the check and is semantically correct for production.

### Task 2: Rewrite audio-stream-stress.js for k6 streaming compatibility
- **File**: `packages/load-test/scenarios/audio-stream-stress.js`
- **Changes**:
  - Add `setup()` that hits health endpoint, reads test-sessions.json, and triggers song playback via `/internal/admin/playlist/play-song` with admin session, then waits for prebuffer
  - Add `teardown()` that stops playback via `/internal/admin/playlist/stop`
  - Use shorter timeout (10s) — enough to receive audio data without wasting VU time
  - Adjust checks: accept that k6 returns partial data on timeout. Check `r.body && r.body.byteLength > 0` for binary data received. Check `r.timings.waiting > 0` for TTFB. Don't rely on `r.status` since k6 may report 0 on timeout.
  - Add `http.expectedStatuses(0, 200)` so timeouts don't inflate `http_req_failed`
  - Adjust thresholds to match realistic streaming behavior

## Verification Steps
- `pnpm -r typecheck` — no type errors
- `pnpm -r lint` — no lint errors
- Review that setup/teardown properly brackets test execution
- Confirm checks are achievable with a running audio stream
