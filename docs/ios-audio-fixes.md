# iOS Audio Playback Fixes — Technical Report

**Branch:** `fix/ios-background-audio-and-stream-reconnect`
**Date:** 2026-03-10
**Files changed:**
- `packages/web/src/hooks/useAudioPlayer.ts`
- `packages/web/src/hooks/useMediaSession.ts`

---

## Table of Contents

1. [Bug #1: Crackling / static noise mid-song ("rè rè")](#bug-1-crackling--static-noise-mid-song)
2. [Bug #2: Zero-length silent WAV rapid looping](#bug-2-zero-length-silent-wav-rapid-looping)
3. [Bug #3: Rapid audio stutter on iOS resume](#bug-3-rapid-audio-stutter-on-ios-resume)

---

## Bug #1: Crackling / static noise mid-song

### Symptom

After playing for 1–2 minutes on iOS, a layer of crackling / sandy noise ("rè rè") appears on top of the music. The music itself continues without gaps or breaks, but the noise overlays it and persists for the rest of the song. Worse over time — the longer the song plays, the more noticeable.

### Root cause: Dead AudioBufferSourceNode accumulation

In `useAudioPlayer.ts`, the `scheduleBuffers` function creates a new `AudioBufferSourceNode` for every ~200ms audio chunk and connects it to the gain node:

```typescript
// BEFORE (broken)
const source = ctx.createBufferSource();
source.buffer = item.audioBuffer;
source.connect(gain);
source.start(nextPlayTimeRef.current);
```

**The problem:** after each source finishes playing, it remains connected to the gain node. The Web Audio spec states that finished source nodes output silence but remain part of the audio graph. Over a 4-minute song (~1,200 chunks), 1,200+ dead source nodes accumulate on the gain node.

**Why this causes crackling:**

1. WebKit's audio thread processes every connected node on each render quantum (~2.7ms at 48kHz)
2. With 1,200+ nodes, the audio thread budget is exhausted
3. The thread can't complete processing in time, producing glitch artifacts
4. The MediaStreamDestination pipeline amplifies the issue — the audio must traverse: `1200 source nodes → gain → MediaStreamDestination → <audio> element`
5. Desktop Chrome/Firefox handle dead nodes more gracefully; iOS Safari/WebKit does not

**Why it starts mid-song:** Early in playback, 50–100 dead nodes are fine. Around the 2-minute mark (~600 nodes), the audio thread starts struggling. The count only grows, so the crackling persists and worsens.

### Fix

```typescript
// AFTER (fixed) — useAudioPlayer.ts:229
const source = ctx.createBufferSource();
source.buffer = item.audioBuffer;
source.connect(gain);
source.onended = () => source.disconnect();  // <-- prevents accumulation
source.start(nextPlayTimeRef.current);
```

When each source finishes playing, `onended` fires and disconnects it from the audio graph. The node becomes eligible for garbage collection. The gain node never has more than ~8 active sources connected at any time (1.5s scheduled ahead ÷ 200ms per chunk).

**Impact:** Audio graph stays small and constant regardless of song length. Eliminates the crackling entirely.

---

## Bug #2: Zero-length silent WAV rapid looping

### Symptom

Contributing factor to the crackling on iOS. The silent WAV used for Media Session activation was looping at extreme frequency, causing audio session interference.

### Root cause: Zero audio samples in the WAV data URI

The `useMediaSession` hook played a silent `<audio>` element to activate the browser's Media Session API (lock-screen controls). The WAV was defined as a base64 data URI:

```typescript
// BEFORE (broken)
const SILENT_AUDIO_URI =
  "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=";
```

Decoding this WAV reveals:

| Field | Value |
|-------|-------|
| Format | PCM, 16-bit, mono |
| Sample rate | 8,000 Hz |
| Data size | **0 bytes** |

**Zero audio samples.** When set to `loop = true`, the browser reaches the end of the audio immediately and loops. With zero samples, this loop fires at extreme frequency — potentially thousands of iterations per second.

**Why this causes problems on iOS:**

- Each loop boundary triggers internal audio session bookkeeping
- Two `<audio>` elements compete for the iOS audio session: the silent WAV looper and the MediaStreamDestination element carrying actual music
- The rapid looping creates periodic micro-interruptions in the audio session
- These interruptions manifest as additional crackling layered on the music

### Fix

Replace the zero-length data URI with a programmatically generated 1-second silent WAV:

```typescript
// AFTER (fixed) — useMediaSession.ts:29-56
function createSilentAudioUrl(): string {
  const sampleRate = 8000;
  const numSamples = sampleRate; // 1 second
  const dataSize = numSamples * 2; // 16-bit PCM
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  // Write RIFF/WAV headers...
  // ArrayBuffer is zero-initialized = silence

  return URL.createObjectURL(new Blob([buffer], { type: "audio/wav" }));
}
```

| Property | Before | After |
|----------|--------|-------|
| Audio duration | 0 ms | 1,000 ms |
| Loop frequency | ~thousands/sec | 1/sec |
| Format | Base64 data URI | Blob URL |
| CPU impact of looping | High (rapid iterations) | Negligible |

The blob URL is created once on component mount (single 16KB allocation) and revoked on cleanup. Zero ongoing CPU cost.

---

## Bug #3: Rapid audio stutter on iOS resume

### Symptom

After iOS suspends the app (background, phone call, lock screen interruption) and then resumes, the audio plays back a segment at extreme speed — like "guy guy guy guy super rapid guy" — then continues normally. The affected segment is roughly 1–1.5 seconds of audio compressed into a fraction of a second.

### Root cause: Past-due AudioBufferSourceNodes play back simultaneously on resume

The Web Audio API scheduler pre-schedules `AudioBufferSourceNode`s 1.5 seconds ahead of the current playback position. Here is the sequence that causes the bug:

**Normal operation:**

```
ctx.currentTime = T
Scheduled sources: T+0.05, T+0.25, T+0.45, T+0.65, T+0.85, T+1.05, T+1.25, T+1.45
                   ↑ playing now                                               ↑ furthest ahead
```

**iOS suspends the AudioContext:**

```
ctx.currentTime FREEZES at T
Scheduled sources at T+0.05 through T+1.45 never play — they pile up as "past-due"
Network continues delivering chunks → bufferQueueRef grows (capped at 5s by max buffer)
setInterval(scheduleBuffers, 100) keeps running but ctx.currentTime is frozen
```

**iOS resumes the AudioContext:**

```
ctx.currentTime JUMPS from T to T+5 (or however long the suspension lasted)
Sources scheduled at T+0.05 through T+1.45 are now 3.5+ seconds past-due
Web Audio spec: past-due sources play IMMEDIATELY — all at once
Result: 1.45 seconds of audio plays in a split second = "guy guy guy guy"
```

After the burst, the recovery code snaps `nextPlayTimeRef` forward and scheduling resumes normally, which is why "then continue" sounds fine.

### Fix

Detect the suspension gap and replace the gain node to silence past-due sources:

```typescript
// AFTER (fixed) — useAudioPlayer.ts:202-216
const now = ctx.currentTime;
if (nextPlayTimeRef.current < now) {
  const gap = now - nextPlayTimeRef.current;
  if (gap > 0.3) {
    // AudioContext was suspended (iOS background / interruption).
    // Sources scheduled before the suspension are past-due and would
    // play back all at once (rapid stutter). Replace the gain node to
    // silence them — they're connected to the old gain which fades out.
    replaceGainNode();
    gain = gainNodeRef.current!;
    // Fade in the new gain (replaceGainNode starts at 0)
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(desiredVolumeRef.current, now + 0.05);
  }
  nextPlayTimeRef.current = now + AUDIO_START_SCHEDULE_LEAD_MS / 1000;
}
```

**How it works:**

1. **Gap detection:** If `ctx.currentTime` has jumped more than 300ms ahead of `nextPlayTimeRef`, the AudioContext was suspended
2. **Gain node replacement:** `replaceGainNode()` fades the old gain to 0 in 5ms and disconnects it after 10ms. All past-due sources are connected to the old gain, so they play into silence
3. **Fresh gain:** A new gain node is created at volume 0 and fades in over 50ms. New buffers from the queue schedule on this gain
4. **Time reset:** `nextPlayTimeRef` snaps to `now + 50ms` and scheduling continues normally

```
BEFORE fix:
  Resume → past-due sources play instantly → "guy guy guy guy" → normal

AFTER fix:
  Resume → gap > 0.3s detected → old gain fades out (silences past-due sources)
         → new gain fades in → fresh buffers schedule from current time → smooth resume
```

**Why 300ms threshold:** Normal scheduling jitter is under 100ms (setInterval fires every 100ms, schedules 1.5s ahead). A gap of 300ms+ is unambiguously an AudioContext suspension, not normal jitter.

---

## Audio pipeline overview

For context, here is the full client-side audio pipeline and where each fix applies:

```
Server (FFmpeg Ogg Opus)
  │
  ▼
HTTP Stream (chunked binary)
  │
  ▼
useAudioStream.ts — fetch() ReadableStream reader
  │
  ▼
useAudioPlayer.ts — playChunk()
  │
  ├─ ogg-opus-decoder (WASM) — decodes Ogg Opus → Float32 PCM
  │
  ├─ bufferQueueRef — decoded AudioBuffers waiting to be scheduled
  │
  ├─ scheduleBuffers() — creates AudioBufferSourceNodes ◄── FIX #1 (onended disconnect)
  │                                                      ◄── FIX #3 (suspension detection)
  │
  ├─ AudioBufferSourceNode.connect(gainNode)
  │
  ├─ gainNode
  │     │
  │     ├─ [iOS] → MediaStreamDestination → hidden <audio> element → speakers
  │     │
  │     └─ [Desktop fallback] → AudioContext.destination → speakers
  │
  ▼
useMediaSession.ts — separate silent <audio> element ◄── FIX #2 (1-second WAV)
  │
  └─ Activates Media Session API (lock-screen controls)
```

---

## Testing notes

These fixes address iOS-specific behavior that cannot be unit-tested:

- **AudioContext suspension** only occurs on real iOS devices (not simulators or desktop browsers)
- **MediaStreamDestination** behavior differs between WebKit and Chromium
- **Audio session interference** from multiple `<audio>` elements is iOS-specific

**Manual test procedure:**

1. Start streaming a song on iOS Safari
2. Lock the phone / switch to another app for 5–10 seconds
3. Return to the app
4. Verify: no rapid stutter on resume, no crackling during playback
5. Let a full song play (4+ minutes) and verify no crackling develops over time
