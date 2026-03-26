# Refactor Large Files — Comprehensive Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Split 14 large files (300–700 lines) into smaller, focused modules. Zero logic changes — pure mechanical extraction.

**Architecture:** Extract sub-components, helper functions, and logical groups into separate files. Each extraction follows the same pattern: create new file, move code, update imports, verify typecheck+lint+tests pass, commit.

**Tech Stack:** TypeScript, Hono, React, TanStack, Tailwind, Web Audio API

---

## Phase 1: Server Lib Files (highest complexity)

### Task 1: Split stream-session.ts (696 → ~4 files)

**Files:**
- Modify: `packages/server/src/lib/stream-session.ts`
- Create: `packages/server/src/lib/audio-extraction.ts`
- Create: `packages/server/src/lib/audio-prefetch.ts`
- Create: `packages/server/src/lib/audio-streaming.ts`

**Grouping:**

| New File | Contents | Lines (approx) |
|---|---|---|
| `stream-session.ts` | Module state, `playAudio()`, `stopAudio()`, `pauseAudio()`, `resumeAudio()`, `seekAudio()`, state queries (`isAudioProcessing`, `isAudioPlaying`, `getCurrentStreamInfo`, `getPausedStreamInfo`, `consumePrefetchedAutoAdvanceSource`) | ~320 |
| `audio-extraction.ts` | `isTransientError()`, `extractWithRetry()` | ~50 |
| `audio-prefetch.ts` | `getNextCandidateYoutubeId()`, `handleQueueOrderChanged()`, `refreshAutoAdvancePrefetchFromDb()`, `prefetchAutoAdvanceSource()` | ~120 |
| `audio-streaming.ts` | `streamAudioChunks()` | ~100 |

**Key dependency chain:** `stream-session.ts` calls `audio-extraction.ts` and `audio-streaming.ts`. `audio-prefetch.ts` calls `audio-extraction.ts`. Move module-level state (activeSession, pausedSession, etc.) to remain in `stream-session.ts` and pass as parameters or export state accessors.

**Step 1:** Create `audio-extraction.ts` — move `isTransientError()` (lines 408–418) and `extractWithRetry()` (lines 420–456).

```typescript
// packages/server/src/lib/audio-extraction.ts
import { FFMPEG_MAX_RETRIES } from "@music-player/shared";
import { extractAudioSource } from "./yt-dlp.js";

export function isTransientError(msg: string): boolean {
  // ... exact code from stream-session.ts lines 408-418
}

export async function extractWithRetry(
  youtubeId: string,
  retries?: number,
): Promise<ReturnType<typeof extractAudioSource>> {
  // ... exact code from stream-session.ts lines 420-456
}
```

**Step 2:** Create `audio-streaming.ts` — move `streamAudioChunks()` (lines 597–696). This function needs imports from `audio-clients.js`, `broadcast.js`, and calls `stopAudio()` from `stream-session.js`.

```typescript
// packages/server/src/lib/audio-streaming.ts
import { pushAudioChunk, closeAllAudioClients } from "./audio-clients.js";
import { broadcastAudioFinished } from "./broadcast.js";
// ... exact code from stream-session.ts lines 597-696
```

**Step 3:** Create `audio-prefetch.ts` — move `getNextCandidateYoutubeId()` (lines 474–495), `handleQueueOrderChanged()` (lines 497–512), `refreshAutoAdvancePrefetchFromDb()` (lines 514–540), `prefetchAutoAdvanceSource()` (lines 542–595). These need access to module state — export getters from `stream-session.ts` for any state they read.

**Step 4:** Update `stream-session.ts` — remove extracted code, add imports from new files. Export any state accessors needed by `audio-prefetch.ts`.

**Step 5:** Run `pnpm -r typecheck && pnpm lint && bun test packages/server/src/lib/stream-session.test.ts packages/server/src/lib/audio-advance.test.ts`

**Step 6:** Commit: `refactor: extract audio extraction, streaming, and prefetch from stream-session`

---

### Task 2: Split youtube.ts (358 → ~3 files)

**Files:**
- Modify: `packages/server/src/lib/youtube.ts`
- Create: `packages/server/src/lib/youtube-metadata.ts`
- Create: `packages/server/src/lib/youtube-search.ts`

**Grouping:**

| New File | Contents | Lines (approx) |
|---|---|---|
| `youtube.ts` | Config (`getApiKey`, `YT_CATEGORIES`), types, utilities (`parseISO8601Duration`, `extractYouTubePlaylistId`), `fetchPlaylistVideoIds()` — re-exports from sub-modules | ~180 |
| `youtube-metadata.ts` | `fetchViaDataApi()`, `fetchViaOEmbed()`, `fetchVideoMetadata()` | ~80 |
| `youtube-search.ts` | `fetchDurationsByVideoId()`, `searchYouTubeVideos()` | ~100 |

**Step 1:** Create `youtube-metadata.ts` — move metadata fetching (lines 149–206). Exports `fetchVideoMetadata()`. Imports `parseISO8601Duration` from `youtube.ts`, `getApiKey` stays in `youtube.ts` (export it).

**Step 2:** Create `youtube-search.ts` — move search (lines 208–286). Exports `searchYouTubeVideos()`. Imports `parseISO8601Duration` and `getApiKey` from `youtube.ts`.

**Step 3:** Update `youtube.ts` — remove extracted code. Re-export from sub-modules so existing consumers don't break:
```typescript
export { fetchVideoMetadata } from "./youtube-metadata.js";
export { searchYouTubeVideos } from "./youtube-search.js";
```

**Step 4:** Run `pnpm -r typecheck && pnpm lint && bun test packages/server/src/lib/youtube.test.ts`

**Step 5:** Commit: `refactor: extract youtube metadata and search into separate modules`

---

### Task 3: Split audio-clients.ts (339 → ~2 files)

**Files:**
- Modify: `packages/server/src/lib/audio-clients.ts`
- Create: `packages/server/src/lib/ogg-parser.ts`

**Grouping:**

| New File | Contents | Lines (approx) |
|---|---|---|
| `audio-clients.ts` | Client registry, connection management, chunk broadcasting, state queries | ~200 |
| `ogg-parser.ts` | `getOggPageSize()`, `getOggGranulePosition()`, `extractOggHeaderPages()` | ~85 |

**Step 1:** Create `ogg-parser.ts` — move Ogg page parsing functions (lines 162–245).

```typescript
// packages/server/src/lib/ogg-parser.ts
export function getOggPageSize(buf: Uint8Array, offset: number): number { ... }
export function getOggGranulePosition(buf: Uint8Array, offset: number): bigint { ... }
export function extractOggHeaderPages(chunk: Uint8Array): { headers: Uint8Array[]; remaining: Uint8Array } | null { ... }
```

**Step 2:** Update `audio-clients.ts` — replace Ogg functions with `import { extractOggHeaderPages } from "./ogg-parser.js"`.

**Step 3:** Run `pnpm -r typecheck && pnpm lint && bun test packages/server/src`

**Step 4:** Commit: `refactor: extract Ogg page parser from audio-clients`

---

### Task 4: Split gamification.ts (411 → ~3 files)

The gamification.ts file spans 5 route prefixes with no cross-section dependencies. Split into focused sub-apps.

**Files:**
- Modify: `packages/server/src/routes/internal/gamification.ts`
- Create: `packages/server/src/routes/internal/skips.ts`
- Create: `packages/server/src/routes/internal/history.ts`

**Grouping:**

| New File | Routes | Lines (approx) |
|---|---|---|
| `skips.ts` | `/skips/use`, `/skips/status` | ~75 |
| `history.ts` | `/history/dates`, `/history/date` | ~65 |
| `gamification.ts` | `/dashboard/stats`, `/achievements/check`, `/achievements/user`, `/leaderboard/rankings`, `/leaderboard/achievements` — mounts skips and history sub-apps | ~280 |

**Step 1:** Create `skips.ts` — move skip routes (lines 23–93). Export as `skipsRoutes`.

**Step 2:** Create `history.ts` — move history routes (lines 349–409). Export as `historyRoutes`.

**Step 3:** Update `gamification.ts` — remove extracted code, import and mount sub-apps:
```typescript
import { skipsRoutes } from "./skips.js";
import { historyRoutes } from "./history.js";
app.route("/skips", skipsRoutes);
app.route("/history", historyRoutes);
```

**Step 4:** Update `internal/index.ts` hub — mount skips and history directly instead of through gamification:
```typescript
app.route("/skips", skipsRoutes);
app.route("/history", historyRoutes);
```
Or keep gamification as the router. Choose whichever keeps the hub cleaner.

**Step 5:** Run `pnpm -r typecheck && pnpm lint && bun test packages/server/src/routes/internal.skips.test.ts`

**Step 6:** Commit: `refactor: extract skips and history routes from gamification`

---

### Task 5: Split admin-playlist.ts (352 → ~2 files)

**Files:**
- Modify: `packages/server/src/routes/internal/admin-playlist.ts`
- Create: `packages/server/src/routes/internal/admin-playback.ts`

**Grouping:**

| New File | Routes | Lines (approx) |
|---|---|---|
| `admin-playback.ts` | `/playlist/play-song`, `/playlist/pause`, `/playlist/resume`, `/playlist/seek`, `/playlist/stop` | ~185 |
| `admin-playlist.ts` | `/playlist/remove-song`, `/playlist/reorder`, `/songs/import-playlist` — mounts playback sub-app | ~170 |

**Step 1:** Create `admin-playback.ts` — move playback control routes (lines 33–217). Export as `adminPlaybackRoutes`.

**Step 2:** Update `admin-playlist.ts` — remove extracted code, mount:
```typescript
import { adminPlaybackRoutes } from "./admin-playback.js";
app.route("/", adminPlaybackRoutes);
```

**Step 3:** Run `pnpm -r typecheck && pnpm lint && bun test packages/server/src/routes/internal.play-song.test.ts`

**Step 4:** Commit: `refactor: extract admin playback control routes`

---

### Task 6: Split playlist.ts (332 → ~2 files)

**Files:**
- Modify: `packages/server/src/routes/internal/playlist.ts`
- Create: `packages/server/src/routes/internal/now-playing.ts`

**Grouping:**

| New File | Routes | Lines (approx) |
|---|---|---|
| `now-playing.ts` | `/now-playing` | ~105 |
| `playlist.ts` | `/today`, `/mark-played`, `/report-unplayable` — mounts now-playing | ~230 |

**Step 1:** Create `now-playing.ts` — move now-playing route (lines 229–330). Export as `nowPlayingRoutes`.

**Step 2:** Update `playlist.ts` — remove extracted code, mount:
```typescript
import { nowPlayingRoutes } from "./now-playing.js";
app.route("/", nowPlayingRoutes);
```

**Step 3:** Run `pnpm -r typecheck && pnpm lint && bun test packages/server/src/routes/internal.now-playing-fallback.test.ts`

**Step 4:** Commit: `refactor: extract now-playing route from playlist`

---

## Phase 2: Web Components (extract sub-components)

### Task 7: Split PlaylistQueueSection.tsx (698 → ~3 files)

**Files:**
- Modify: `packages/web/src/components/PlaylistQueueSection.tsx`
- Create: `packages/web/src/components/PlaylistQueueRow.tsx`
- Create: `packages/web/src/components/FallbackBanner.tsx`

**Step 1:** Create `PlaylistQueueRow.tsx` — move `PlaylistQueueRow` component (lines 512–680) and `rankVariants` constant (lines 489–493). Define a props interface for the callbacks it receives from the parent.

```tsx
// packages/web/src/components/PlaylistQueueRow.tsx
interface PlaylistQueueRowProps {
  song: PlaylistSong;
  index: number;
  isPlaying: boolean;
  isAdmin: boolean;
  onPlay: (song: PlaylistSong) => void;
  onVote: (songId: number) => void;
  onFlag: (songId: number) => void;
  onUnflag: (songId: number) => void;
  onRemove: (songId: number) => void;
  // ... (extract exact props from usage)
}
```

**Step 2:** Create `FallbackBanner.tsx` — move `FallbackBanner` component (lines 684–698).

```tsx
// packages/web/src/components/FallbackBanner.tsx
interface FallbackBannerProps {
  fallbackDate: string;
}
export function FallbackBanner({ fallbackDate }: FallbackBannerProps): ReactNode { ... }
```

**Step 3:** Update `PlaylistQueueSection.tsx` — import from new files. Remove moved code.

**Step 4:** Run `pnpm -r typecheck && pnpm lint && pnpm test:web`

**Step 5:** Commit: `refactor: extract PlaylistQueueRow and FallbackBanner components`

---

### Task 8: Split flagged.tsx (541 → ~4 files)

**Files:**
- Modify: `packages/web/src/routes/_app/admin/flagged.tsx`
- Create: `packages/web/src/components/admin/FlaggedToolbar.tsx`
- Create: `packages/web/src/components/admin/FlaggerList.tsx`
- Create: `packages/web/src/components/admin/FlaggedSongRow.tsx`

**Step 1:** Create `FlaggerList.tsx` — move `FlaggerList` component (lines 132–181). It has its own query for flag details.

**Step 2:** Create `FlaggedSongRow.tsx` — move `FlaggedSongRow` component (lines 195–327). Uses `FlaggerList` internally.

**Step 3:** Create `FlaggedToolbar.tsx` — move `Toolbar` component (lines 47–124). Complex filter/selection UI.

**Step 4:** Update `flagged.tsx` — import from new files, keep `FlaggedPage`, `applyFilters`, `formatDate`, `formatDateTime`.

**Step 5:** Run `pnpm -r typecheck && pnpm lint && pnpm test:web`

**Step 6:** Commit: `refactor: extract flagged admin sub-components`

---

### Task 9: Split blacklist.tsx (461 → ~3 files)

**Files:**
- Modify: `packages/web/src/routes/_app/admin/blacklist.tsx`
- Create: `packages/web/src/components/admin/BlockSongModal.tsx`
- Create: `packages/web/src/components/admin/GenreToggle.tsx`

**Step 1:** Create `BlockSongModal.tsx` — move `BlockSongModal` (lines 55–222) and `toYoutubeUrl` helper (lines 37–47). This component has its own state and preview logic.

**Step 2:** Create `GenreToggle.tsx` — move `GenreToggle` (lines 233–245) and `YouTubeThumbnail` (lines 253–268) — two small related components.

**Step 3:** Update `blacklist.tsx` — import from new files, keep `BlacklistPage`.

**Step 4:** Run `pnpm -r typecheck && pnpm lint && pnpm test:web`

**Step 5:** Commit: `refactor: extract blacklist admin sub-components`

---

### Task 10: Split AddSongSection.tsx (380 → ~2 files)

**Files:**
- Modify: `packages/web/src/components/AddSongSection.tsx`
- Create: `packages/web/src/lib/youtube-utils.ts`

**Step 1:** Create `youtube-utils.ts` — move `extractYoutubeId` (lines 338–343), `extractYouTubePlaylistId` (lines 345–367), `formatDuration` (lines 369–380). These are pure utility functions.

```typescript
// packages/web/src/lib/youtube-utils.ts
export function extractYoutubeId(url: string): string | null { ... }
export function extractYouTubePlaylistId(url: string): string | null { ... }
export function formatDuration(seconds: number): string { ... }
```

**Step 2:** Update `AddSongSection.tsx` — import utilities from `youtube-utils.ts`.

**Step 3:** Check if `extractYoutubeId` / `extractYouTubePlaylistId` are duplicated elsewhere (e.g., in `add-song.ts` on server). If so, consider moving to shared package. Note: server already has its own `extractYoutubeId` in `lib/add-song.ts` — keep them separate for now since web version may differ.

**Step 4:** Run `pnpm -r typecheck && pnpm lint && pnpm test:web`

**Step 5:** Commit: `refactor: extract youtube URL utilities from AddSongSection`

---

### Task 11: Split NowPlayingBar.tsx (334 → ~2 files)

**Files:**
- Modify: `packages/web/src/components/NowPlayingBar.tsx`
- Create: `packages/web/src/components/VolumeControl.tsx`

**Step 1:** Create `VolumeControl.tsx` — extract volume slider UI, mute toggle, and `readStoredVolume` helper. The volume logic (state, localStorage persistence, mute toggle) is a self-contained section (lines 63–71, 110–117, 119–166, render lines ~280–330).

```tsx
// packages/web/src/components/VolumeControl.tsx
interface VolumeControlProps {
  volume: number;
  onVolumeChange: (volume: number) => void;
  onMuteToggle: () => void;
  isMuted: boolean;
}
export function VolumeControl({ volume, onVolumeChange, onMuteToggle, isMuted }: VolumeControlProps): ReactNode { ... }
```

**Step 2:** Update `NowPlayingBar.tsx` — keep volume state management in parent, pass props to `VolumeControl`.

**Step 3:** Run `pnpm -r typecheck && pnpm lint && pnpm test:web`

**Step 4:** Commit: `refactor: extract VolumeControl from NowPlayingBar`

---

## Phase 3: Web Lib & Hooks

### Task 12: Split guided-demo-flows.ts (415 → ~2 files)

**Files:**
- Modify: `packages/web/src/lib/guided-demo-flows.ts`
- Create: `packages/web/src/lib/guided-demo-helpers.ts`

**Step 1:** Create `guided-demo-helpers.ts` — move helper functions `setInputValue` (lines 43–49) and `setTextareaValue` (lines 51–58), plus the constants block (lines 29–41: demo URLs, YouTube IDs, flag reasons).

```typescript
// packages/web/src/lib/guided-demo-helpers.ts
export const DEMO_YOUTUBE_URL = "...";
export const DEMO_YOUTUBE_ID_2 = "...";
// ...
export function setInputValue(selector: string, value: string): void { ... }
export function setTextareaValue(selector: string, value: string): void { ... }
```

**Step 2:** Update `guided-demo-flows.ts` — import helpers from new file. The flow definitions stay in place (they're data, not logic, and benefit from being in one file for readability).

**Step 3:** Run `pnpm -r typecheck && pnpm lint && pnpm test:web`

**Step 4:** Commit: `refactor: extract guided demo helpers and constants`

---

### Task 13: Split useAudioStream.ts (431 → ~2 files)

**Files:**
- Modify: `packages/web/src/hooks/useAudioStream.ts`
- Create: `packages/web/src/hooks/useStreamProgress.ts`

**Step 1:** Create `useStreamProgress.ts` — extract the progress tracking effect (lines 87–132) into a standalone hook.

```typescript
// packages/web/src/hooks/useStreamProgress.ts
export function useStreamProgress(
  startedAtMs: number | null,
  durationSeconds: number | null,
  isPaused: boolean,
  pausedAtSeconds: number | null,
): { currentTime: number; progress: number } { ... }
```

**Step 2:** Update `useAudioStream.ts` — use `useStreamProgress()` instead of inline effect. Returns progress data.

**Step 3:** Run `pnpm -r typecheck && pnpm lint && pnpm test:web`

**Step 4:** Commit: `refactor: extract stream progress tracking hook`

---

### Task 14: Split useAudioPlayer.ts (326 → ~2 files)

**Files:**
- Modify: `packages/web/src/hooks/useAudioPlayer.ts`
- Create: `packages/web/src/lib/opus-decoder-factory.ts`

**Step 1:** Create `opus-decoder-factory.ts` — extract decoder initialization logic (`ensureDecoder`, lines 61–87) into a factory function. This handles lazy-loading `ogg-opus-decoder` and caching the instance.

```typescript
// packages/web/src/lib/opus-decoder-factory.ts
import type { OggOpusDecoder } from "ogg-opus-decoder";

let cachedDecoder: OggOpusDecoder | null = null;

export async function getOrCreateDecoder(sampleRate: number): Promise<OggOpusDecoder> { ... }
export function resetDecoder(): void { cachedDecoder = null; }
```

**Step 2:** Update `useAudioPlayer.ts` — import from `opus-decoder-factory.ts`, remove inline decoder management.

**Step 3:** Run `pnpm -r typecheck && pnpm lint && pnpm test:web`

**Step 4:** Commit: `refactor: extract opus decoder factory from useAudioPlayer`

---

## Summary

| Phase | Task | File | From | To | Impact |
|---|---|---|---|---|---|
| 1 | 1 | stream-session.ts | 696 | ~320 + 3 files | High |
| 1 | 2 | youtube.ts | 358 | ~180 + 2 files | Medium |
| 1 | 3 | audio-clients.ts | 339 | ~255 + 1 file | Medium |
| 1 | 4 | gamification.ts | 411 | ~280 + 2 files | Medium |
| 1 | 5 | admin-playlist.ts | 352 | ~170 + 1 file | Medium |
| 1 | 6 | playlist.ts | 332 | ~230 + 1 file | Low |
| 2 | 7 | PlaylistQueueSection.tsx | 698 | ~485 + 2 files | High |
| 2 | 8 | flagged.tsx | 541 | ~200 + 3 files | High |
| 2 | 9 | blacklist.tsx | 461 | ~200 + 2 files | Medium |
| 2 | 10 | AddSongSection.tsx | 380 | ~335 + 1 file | Low |
| 2 | 11 | NowPlayingBar.tsx | 334 | ~260 + 1 file | Low |
| 3 | 12 | guided-demo-flows.ts | 415 | ~370 + 1 file | Low |
| 3 | 13 | useAudioStream.ts | 431 | ~380 + 1 file | Low |
| 3 | 14 | useAudioPlayer.ts | 326 | ~280 + 1 file | Low |

**Total: 14 tasks, ~23 new files created**

Each task follows: extract → update imports → typecheck → lint → test → commit. Tasks within the same phase are independent and can be executed in any order.
