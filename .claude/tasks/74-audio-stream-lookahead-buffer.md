# Task 74 — Audio Stream Lookahead Buffer

**Phase:** 5 — Audio Streaming Polish
**Depends on:** —
**Blocks:** —
**Branch:** `fix/74-audio-stream-lookahead-buffer`

---

## Goal

Eliminate mid-song audio breaks (sub-second to ~2s gaps, 1-3 times per song) caused by FFmpeg's `-re` real-time pacing flag. The flag prevents the browser from building any buffer ahead of the current playback position, so any jitter in the YouTube CDN → VPS → client chain immediately causes an audible gap.

Replace `-re` with a server-side read throttle that allows FFmpeg to run ahead by up to 60 seconds, giving the browser's native `<audio>` element a healthy buffer cushion while keeping memory bounded (~1.2MB at 160kbps).

---

## Design

### Remove `-re` from FFmpeg pipeline

In `packages/server/src/lib/ffmpeg-pipeline.ts`, remove the `-re` flag from the args array. FFmpeg will now output as fast as it can transcode.

### Add server-side read throttle in `streamAudioChunks`

In `packages/server/src/lib/audio-streaming.ts`, add a throttle to the `for await` chunk loop:

1. Track cumulative bytes sent to `pushAudioChunk`
2. Derive audio-seconds-sent from `bytesSent / (bitrate / 8)`
3. Derive wall-seconds-elapsed from `Date.now() - loopStartTime`
4. If `audioSecondsSent - wallSecondsElapsed > LOOKAHEAD_BUDGET_S`, sleep the difference
5. FFmpeg naturally backpressures when stdout pipe fills (OS-level), so no data is lost

### New constant

Add `AUDIO_LOOKAHEAD_BUDGET_S = 60` to `packages/shared/src/constants.ts`.

### Behavior by song length

- **Short songs (< 60s)**: Throttle never activates; FFmpeg finishes fast, all data delivered immediately
- **Normal songs (3-5min)**: FFmpeg races 60s ahead, throttle kicks in, then paces at ~1.02x real-time
- **Long content (1-4hr)**: Same as normal — 60s ahead, steady pacing, memory stays at ~1.2MB

### What stays the same

- Prebuffer logic (500ms) — unchanged, still gates the initial `AUDIO_READY` broadcast
- Flush interval (25ms) — unchanged, still coalesces chunks for TCP efficiency
- Auto-advance timing — still based on `streamStartedAt` from prebuffer completion; accuracy within ~60s which is fine since auto-advance uses the FFmpeg exit event, not wall-clock
- Client-side `useAudioStream.ts` — no changes needed; browser `<audio>` element handles the bigger buffer natively
- FFmpeg retry logic — unchanged; `resetStreamState()` clears buffer, new FFmpeg instance starts fresh

---

## Acceptance Criteria

- [ ] `-re` flag removed from `createFfmpegPipeline` args
- [ ] `AUDIO_LOOKAHEAD_BUDGET_S` constant added to shared constants
- [ ] Read throttle implemented in `streamAudioChunks` chunk loop
- [ ] Short songs (< 60s) stream without throttle delay
- [ ] Long songs pace at ~1x real-time after initial 60s burst
- [ ] Existing server tests pass (`pnpm test:server`)
- [ ] Existing web tests pass (`pnpm test:web`)
- [ ] Manual test: play a song on VPS, confirm no mid-song audio gaps
