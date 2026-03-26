# Task 72 — Audio Preload Next Song

**Phase:** 6 — Audio Streaming
**Depends on:** 33 (yt-dlp-audio-streaming), 35 (continuous-queue-loop)
**Branch:** `feat/72-audio-preload-next-song`

---

## Goal

While the current song is playing, preload the next song's audio at full network speed (no `-re`) into a memory deque, up to `AUDIO_PRELOAD_SECONDS` (default 30s). When the next song becomes now-playing, serve the buffered pages immediately then hand off to a live `-re` FFmpeg stream seeking past the buffered portion. This eliminates startup latency and warms up the CDN stream for reliable playback. Also fixes songs being cut off early by removing the hard `-t` duration cap from the audio FFmpeg pipeline (audio only — video/karaoke pipeline untouched).

---

## Architecture

### New module: `packages/server/src/lib/audio-preload.ts`

State machine: `idle → loading → ready → consumed` (or `discarded` on cancel)

**State:**
- `status`: `'idle' | 'loading' | 'ready' | 'discarded' | 'consumed'`
- `pages`: `Uint8Array[]` — accumulated Ogg pages
- `accumulatedGranules`: `number` — running granule total (Opus @ 48kHz)
- `exactSeekSeconds`: `number` — `accumulatedGranules / 48000` at stop time
- `ffmpegProcess`: subprocess handle or null
- `candidateSongId`: `number` — which song was preloaded

**API:**
- `startPreload(song)` — spawn FFmpeg (no `-re`, no `-t`), collect Ogg pages
- `consume()` → `{ pages, seekSeconds }`, state → `consumed`
- `discard()` — kill FFmpeg, clear pages, state → `idle`
- `getStatus()` — for logging/debug

### Integration points

| File | Change |
|---|---|
| `audio-clients.ts` | After prebuffer flush completes → call `startPreload(nextSong)` |
| `audio-prefetch.ts` | Feed CDN URL to preload (already extracted) |
| `audio-advance.ts` | Before spawning FFmpeg → check `consume()`; if ready use preloaded pages + seek |
| `stream-session.ts` | On skip/queue change → call `discard()` |
| `ffmpeg-pipeline.ts` | Remove `-t` duration cap from audio path; grace period timer += 60s padding |

---

## Granule Tracking

Ogg Opus uses 48kHz sample rate. Stop threshold:
```
AUDIO_PRELOAD_SECONDS × 48000 granules
```
Use existing `getOggGranulePosition()` from `ogg-parser.ts` to accumulate granules per page. Exact seek value for live handoff:
```ts
const seekSeconds = accumulatedGranules / 48000  // e.g. 30.021s
```

---

## Playback Flow

**Buffer ready:**
```
consume() → { pages, seekSeconds }
  ├─ push all pages → audio-clients (existing pushAudioChunk path)
  └─ spawn live FFmpeg: -ss <seekSeconds> -re (no -t cap)
       └─ strip OpusHead + OpusTags from live FFmpeg output
            └─ continue streaming normally
```

**Buffer not ready (fallback):**
```
getStatus() !== 'ready'
  └─ discard() any partial buffer
       └─ spawn FFmpeg: -ss 0 -re  ← today's behavior unchanged
```

---

## New Constant

```ts
// packages/shared/src/constants.ts
AUDIO_PRELOAD_SECONDS = 30
```

---

## Song-End Fix (Audio Only)

**Problem:** `ffmpeg-pipeline.ts` passes `-t remainingSeconds` to FFmpeg. If `duration_seconds` in DB is slightly short, FFmpeg exits early → song cut off.

**Fix:** Remove `-t` cap from the **audio** FFmpeg pipeline. Let FFmpeg run to natural exit (code 0). Grace period timer stays but with `duration_seconds + 60s` padding as safety net only. Video/karaoke pipeline untouched.

---

## Edge Cases

| Case | Behavior |
|---|---|
| Song < 30s | Preload FFmpeg exits naturally (code 0), pages = full song, no live handoff needed |
| Song changes before buffer ready | `discard()` → kill FFmpeg, fall back to normal live stream |
| Preload FFmpeg crashes | Log error, state → `idle`, playback falls back silently |
| CDN URL expires | Preload already consumed URL; 30s pages in memory served fine; live handoff re-uses 6h-cached URL |
| Preload FFmpeg CPU spike | Runs at full speed but only ~30s of audio → finishes in a few seconds, brief spike |

---

## Acceptance Criteria

- [ ] Preload starts after `audio:ready` fires for the current song
- [ ] FFmpeg for preload runs without `-re` or `-t` flags
- [ ] Granule accumulation stops at `AUDIO_PRELOAD_SECONDS × 48000`
- [ ] `exactSeekSeconds` is calculated from granules, not from `duration_seconds`
- [ ] On song advance with buffer ready: buffered pages served first, then live FFmpeg at `-ss exactSeekSeconds -re`
- [ ] Live handoff FFmpeg output has OpusHead + OpusTags stripped
- [ ] On song advance with buffer not ready: falls back to normal live stream (no regression)
- [ ] On skip or queue reshuffle: `discard()` called, preload FFmpeg killed, partial buffer cleared
- [ ] Audio FFmpeg pipeline no longer passes `-t` duration cap
- [ ] Grace period timer uses `duration_seconds + 60s` as safety padding
- [ ] Video/karaoke pipeline completely untouched
- [ ] `AUDIO_PRELOAD_SECONDS = 30` defined in shared constants
- [ ] Songs that previously cut off early now play to natural end
