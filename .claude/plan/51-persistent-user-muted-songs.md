# Persistent Per-User Muted Songs — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Replace localStorage scheduled mutes with DB-backed per-user muted songs keyed by `youtube_id`, persisting across days/devices/sessions.

**Architecture:** New `user_muted_songs` table (V10 migration) with `(user_id, youtube_id)` PK. Server mute/unmute endpoints mirror the flag/unflag pattern. Playlist response includes `muted_youtube_ids` array so the client knows mute state on load. All localStorage mute code is removed.

**Tech Stack:** bun:sqlite (server), Hono routes, TanStack Start server functions, TanStack Query invalidation, Zod validation.

---

### Task 1: V10 Database Migration

**Files:**
- Modify: `packages/server/src/lib/db-schema.ts`

**Step 1: Add SCHEMA_V10 constant after SCHEMA_V9 (line 146)**

```typescript
const SCHEMA_V10 = `
  CREATE TABLE IF NOT EXISTS user_muted_songs (
    user_id    TEXT NOT NULL REFERENCES users(slack_id),
    youtube_id TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, youtube_id)
  );
`;
```

**Step 2: Add V10 migration block inside `runMigrations()` after the V9 block (after line 201)**

```typescript
  const v10 = db.prepare("SELECT version FROM _migrations WHERE version = 10").get();
  if (!v10) {
    db.exec(SCHEMA_V10);
    db.prepare("INSERT INTO _migrations (version) VALUES (10)").run();
  }
```

**Step 3: Verify migration runs**

Run: `pnpm --filter @music-player/server dev` (start and stop to trigger migration)
Expected: No errors, table created

**Step 4: Commit**

```bash
git add packages/server/src/lib/db-schema.ts
git commit -m "feat(server): add V10 migration for user_muted_songs table"
```

---

### Task 2: Shared Types — Add `muted_youtube_ids` to PlaylistResponse

**Files:**
- Modify: `packages/shared/src/types.ts`

**Step 1: Add `muted_youtube_ids` to `PlaylistResponse` interface**

Find the `PlaylistResponse` interface (around line 154) and add the new field:

```typescript
export interface PlaylistResponse {
  songs: PlaylistSong[];
  is_fallback: boolean;
  fallback_date: string | null;
  is_custom_order: boolean;
  muted_youtube_ids: string[];
}
```

**Step 2: Add mute/unmute result types** (after the `FlagCount` interface, around line 215)

```typescript
export interface MuteSongResult {
  youtube_id: string;
}
```

**Step 3: Type-check**

Run: `pnpm -r typecheck`
Expected: Errors in server + web where `PlaylistResponse` is constructed without `muted_youtube_ids` — that's correct, we'll fix those next.

**Step 4: Commit**

```bash
git add packages/shared/src/types.ts
git commit -m "feat(shared): add muted_youtube_ids to PlaylistResponse type"
```

---

### Task 3: Server — Playlist Endpoint Returns Muted YouTube IDs

**Files:**
- Modify: `packages/server/src/routes/internal/playlist.ts`

**Step 1: Query user's muted youtube_ids in the `/today` handler**

In the `app.post("/today", ...)` handler (line 24), after `const userId = user.slack_id;` (line 29), add the muted query:

```typescript
  const mutedRows = db
    .prepare(`SELECT youtube_id FROM user_muted_songs WHERE user_id = ?1`)
    .all(userId) as { youtube_id: string }[];
  const mutedYoutubeIds = mutedRows.map((r) => r.youtube_id);
```

**Step 2: Add `muted_youtube_ids` to all three response paths**

In the success response (line 87):
```typescript
    const response: PlaylistResponse = {
      songs,
      is_fallback: false,
      fallback_date: null,
      is_custom_order: isCustomOrder,
      muted_youtube_ids: mutedYoutubeIds,
    };
```

In the fallback response (line 114):
```typescript
    const response: PlaylistResponse = {
      songs,
      is_fallback: true,
      fallback_date: yesterdayStr,
      is_custom_order: false,
      muted_youtube_ids: mutedYoutubeIds,
    };
```

In the empty response (line 123):
```typescript
  const emptyResponse: PlaylistResponse = {
    songs: [],
    is_fallback: false,
    fallback_date: null,
    is_custom_order: false,
    muted_youtube_ids: mutedYoutubeIds,
  };
```

**Step 3: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: Server passes. Web may still have errors (fixed in later tasks).

**Step 4: Commit**

```bash
git add packages/server/src/routes/internal/playlist.ts
git commit -m "feat(server): include muted_youtube_ids in playlist response"
```

---

### Task 4: Server — Mute and Unmute Endpoints

**Files:**
- Modify: `packages/server/src/routes/internal/songs.ts`

**Step 1: Add mute endpoint after the unflag endpoint block**

Add `authMiddleware`, schema, and handler — following the exact flag/unflag pattern:

```typescript
// ── Songs/mute routes ──────────────────────────────────────────────

app.use("/mute", authMiddleware);

const muteSongSchema = z.object({
  song_id: z.number().int().positive(),
});

app.post("/mute", async (c): Promise<Response> => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(muteSongSchema, body, c);
  if (error) return error;

  const song = db
    .prepare(`SELECT id, youtube_id FROM songs WHERE id = ?1`)
    .get(data.song_id) as { id: number; youtube_id: string } | null;

  if (!song) {
    return c.json({ success: false, error: "Song not found" }, 404);
  }

  db.prepare(
    `INSERT OR IGNORE INTO user_muted_songs (user_id, youtube_id) VALUES (?1, ?2)`,
  ).run(user.slack_id, song.youtube_id);

  return c.json({
    success: true,
    data: { youtube_id: song.youtube_id } satisfies MuteSongResult,
  });
});
```

**Step 2: Add unmute endpoint**

```typescript
app.use("/unmute", authMiddleware);

const unmuteSongSchema = z.object({
  youtube_id: z.string().min(1),
});

app.post("/unmute", async (c): Promise<Response> => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(unmuteSongSchema, body, c);
  if (error) return error;

  db.prepare(
    `DELETE FROM user_muted_songs WHERE user_id = ?1 AND youtube_id = ?2`,
  ).run(user.slack_id, data.youtube_id);

  return c.json({ success: true });
});
```

**Step 3: Add `MuteSongResult` to the import from `@music-player/shared` at the top of the file**

Find the existing import (around line 1-3) and add `MuteSongResult`:

```typescript
import type { ..., MuteSongResult } from "@music-player/shared";
```

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`

**Step 5: Commit**

```bash
git add packages/server/src/routes/internal/songs.ts
git commit -m "feat(server): add mute/unmute song endpoints"
```

---

### Task 5: Web — Server Functions for Mute/Unmute

**Files:**
- Create: `packages/web/src/lib/muted-songs.ts`

**Step 1: Create the server functions file**

Follow the exact pattern from `packages/web/src/lib/flags.ts`:

```typescript
import type { MuteSongResult } from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

const muteSongInputSchema = z.object({
  song_id: z.number().int().positive(),
});

export const muteSong = createServerFn({ method: "POST" })
  .inputValidator(muteSongInputSchema)
  .handler(async ({ data }): Promise<MuteSongResult> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<MuteSongResult>("/songs/mute", {
      session_id: sessionId,
      song_id: data.song_id,
    });
  });

const unmuteSongInputSchema = z.object({
  youtube_id: z.string().min(1),
});

export const unmuteSong = createServerFn({ method: "POST" })
  .inputValidator(unmuteSongInputSchema)
  .handler(async ({ data }): Promise<void> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    await forwardToServer<void>("/songs/unmute", {
      session_id: sessionId,
      youtube_id: data.youtube_id,
    });
  });
```

**Step 2: Lint**

Run: `pnpm lint`

**Step 3: Commit**

```bash
git add packages/web/src/lib/muted-songs.ts
git commit -m "feat(web): add muteSong/unmuteSong server functions"
```

---

### Task 6: Web — Replace localStorage Mute in PlaylistQueueSection

**Files:**
- Modify: `packages/web/src/components/PlaylistQueueSection.tsx`

This is the main wiring task. The component currently uses `scheduledMutedSongIds` state initialized from localStorage and updated via custom events. Replace it with data from the playlist response + mutations.

**Step 1: Remove old imports**

Remove these imports (around lines 12-17):
```typescript
import {
  readScheduledSongMutes,
  removeScheduledSongMute,
  SONG_MUTE_SCHEDULE_UPDATED_EVENT,
  toggleScheduledSongMute,
} from "../lib/scheduled-song-mutes.js";
```

Add new import:
```typescript
import { muteSong, unmuteSong } from "../lib/muted-songs.js";
```

**Step 2: Remove `scheduledMutedSongIds` state and its event listener**

Remove the state (around line 185-187):
```typescript
  const [scheduledMutedSongIds, setScheduledMutedSongIds] = useState<number[]>(() =>
    readScheduledSongMutes(),
  );
```

Remove the `useEffect` that listens to `SONG_MUTE_SCHEDULE_UPDATED_EVENT` (around lines 204-213):
```typescript
  useEffect(() => {
    const onScheduledMuteUpdate = (event: Event): void => {
      const customEvent = event as CustomEvent<number[]>;
      setScheduledMutedSongIds(Array.isArray(customEvent.detail) ? customEvent.detail : []);
    };

    window.addEventListener(SONG_MUTE_SCHEDULE_UPDATED_EVENT, onScheduledMuteUpdate);
    return () =>
      window.removeEventListener(SONG_MUTE_SCHEDULE_UPDATED_EVENT, onScheduledMuteUpdate);
  }, []);
```

**Step 3: Derive muted state from playlist data**

Add near the top of the component (after `const songs = data?.songs ?? [];`):
```typescript
  const mutedYoutubeIds = data?.muted_youtube_ids ?? [];
```

**Step 4: Replace `handleToggleMuteSchedule`**

Replace the old handler (around line 258-261):
```typescript
  const handleToggleMuteSchedule = useCallback((songId: number): void => {
    const next = toggleScheduledSongMute(songId);
    setScheduledMutedSongIds(next);
  }, []);
```

With a mutation-based handler:
```typescript
  const muteMutation = useMutation({
    mutationFn: async ({ songId, youtubeId, isMuted }: { songId: number; youtubeId: string; isMuted: boolean }) => {
      if (isMuted) {
        await unmuteSong({ data: { youtube_id: youtubeId } });
      } else {
        await muteSong({ data: { song_id: songId } });
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
    },
  });

  const handleToggleMuteSchedule = useCallback(
    (songId: number): void => {
      const song = songs.find((s) => s.id === songId);
      if (!song) return;
      const isMuted = mutedYoutubeIds.includes(song.youtube_id);
      muteMutation.mutate({ songId, youtubeId: song.youtube_id, isMuted });
    },
    [songs, mutedYoutubeIds, muteMutation],
  );
```

**Step 5: Update flag mutation's onSuccess**

In the `flagMutation.onSuccess` handler (around line 104-109), remove the `removeScheduledSongMute` call:
```typescript
// REMOVE this line:
const next = removeScheduledSongMute(song_id);
setScheduledMutedSongIds(next);
```

The playlist query invalidation already handles the state refresh.

**Step 6: Update `isMuteScheduled` prop derivation in row rendering**

Where rows are rendered (lines ~435, ~484), change from song ID matching to youtube_id matching:

Old:
```typescript
isMuteScheduled={scheduledMutedSongIds.includes(song.id)}
```

New (for both the now-playing row and queue rows):
```typescript
isMuteScheduled={mutedYoutubeIds.includes(song.youtube_id)}
```

**Step 7: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`

**Step 8: Commit**

```bash
git add packages/web/src/components/PlaylistQueueSection.tsx
git commit -m "feat(web): replace localStorage mute with DB-backed mute in PlaylistQueueSection"
```

---

### Task 7: Web — Replace localStorage Mute in NowPlayingBar

**Files:**
- Modify: `packages/web/src/components/NowPlayingBar.tsx`
- Modify: `packages/web/src/routes/_app.tsx` (pass new prop)

This is the most delicate task. NowPlayingBar currently uses `scheduledMuteActiveRef`, `muteUntilNext` state, and listens to `SONG_MUTE_SCHEDULE_UPDATED_EVENT`. Replace with a `userMutedNowPlaying` prop (like `userFlaggedNowPlaying`).

**Step 1: Add `userMutedNowPlaying` prop and `onUnmuteSong` callback to NowPlayingBarProps**

```typescript
interface NowPlayingBarProps {
  song: NowPlaying | null;
  isLoading?: boolean;
  onVote: (songId: number) => void;
  isAdmin: boolean;
  userFlaggedNowPlaying?: boolean;
  userMutedNowPlaying?: boolean;
  onMuteSong?: (songId: number) => void;
  onUnmuteSong?: (youtubeId: string) => void;
  // ... rest unchanged
}
```

**Step 2: Remove old scheduled-mute imports**

Remove:
```typescript
import {
  readScheduledSongMutes,
  removeScheduledSongMute,
  SONG_MUTE_SCHEDULE_UPDATED_EVENT,
} from "../lib/scheduled-song-mutes.js";
```

**Step 3: Remove `scheduledMuteActiveRef` and related effects**

Remove `const scheduledMuteActiveRef = useRef(false);` (line 99).

Remove the two `useEffect` blocks that use `readScheduledSongMutes` and `SONG_MUTE_SCHEDULE_UPDATED_EVENT` (lines 187-230).

**Step 4: Replace auto-mute logic for scheduled mutes with `userMutedNowPlaying`**

Add a new effect after the `userFlaggedNowPlaying` effect (after line 170). This mirrors the flag-mute pattern:

```typescript
  // Auto-mute when user has muted the now-playing song (DB-backed)
  const dbMutedRef = useRef(false);
  useEffect(() => {
    if (userMutedNowPlaying && !dbMutedRef.current && !flagMutedRef.current) {
      dbMutedRef.current = true;
      activateMuteUntilNext();
    } else if (!userMutedNowPlaying && dbMutedRef.current) {
      dbMutedRef.current = false;
      if (muteUntilNext && !flagMutedRef.current) {
        setMuteUntilNext(false);
        const restored = Math.max(lastNonZeroVolume, 0.05);
        setVolumeState(restored);
        setVolume(restored);
        setIsMuted(false);
      }
    }
  }, [userMutedNowPlaying, lastNonZeroVolume, setVolume, activateMuteUntilNext, muteUntilNext]);
```

Reset `dbMutedRef` in the song-change effect (line 140-154), alongside `flagMutedRef.current = false`:
```typescript
    dbMutedRef.current = false;
```

**Step 5: Update `clearMuteUntilNext` to call `onUnmuteSong`**

The current `clearMuteUntilNext` calls `removeScheduledSongMute`. Replace with the callback:

```typescript
  const clearMuteUntilNext = useCallback(() => {
    if (userFlaggedNowPlaying || !muteUntilNext) return;

    setMuteUntilNext(false);
    const restored = Math.max(lastNonZeroVolume, 0.05);
    setVolumeState(restored);
    setVolume(restored);
    setIsMuted(false);

    if (song?.youtube_id && userMutedNowPlaying) {
      onUnmuteSong?.(song.youtube_id);
    }
  }, [userFlaggedNowPlaying, muteUntilNext, lastNonZeroVolume, setVolume, song?.youtube_id, userMutedNowPlaying, onUnmuteSong]);
```

**Step 6: Update `handleCenterControl`, `handleMuteToggle`, `handleVolumeChange`**

These handlers currently call `removeScheduledSongMute` when clearing mute. Replace with `onUnmuteSong`:

In all three handlers, replace:
```typescript
if (song?.id) removeScheduledSongMute(song.id);
// or
if (song.id) removeScheduledSongMute(song.id);
```

With:
```typescript
if (song?.youtube_id && userMutedNowPlaying) {
  onUnmuteSong?.(song.youtube_id);
}
```

**Step 7: Update `toggleMuteUntilNext` to call mute/unmute**

The bell button in the desktop bar toggles mute. Now it should also call the server:

```typescript
  const toggleMuteUntilNext = useCallback(() => {
    if (muteUntilNext) {
      setMuteUntilNext(false);
      const restored = Math.max(lastNonZeroVolume, 0.05);
      setVolumeState(restored);
      setVolume(restored);
      setIsMuted(false);
      if (song?.youtube_id && userMutedNowPlaying) {
        onUnmuteSong?.(song.youtube_id);
      }
    } else {
      activateMuteUntilNext();
      if (song?.id) {
        onMuteSong?.(song.id);
      }
    }
  }, [muteUntilNext, lastNonZeroVolume, setVolume, activateMuteUntilNext, song?.id, song?.youtube_id, userMutedNowPlaying, onMuteSong, onUnmuteSong]);
```

**Step 8: Wire props in `_app.tsx`**

In `packages/web/src/routes/_app.tsx`, find where `NowPlayingBar` is rendered (around line 300) and add the new props:

```typescript
  const muteMutation = useMutation({
    mutationFn: (songId: number) => muteSong({ data: { song_id: songId } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
    },
  });

  const unmuteMutation = useMutation({
    mutationFn: (youtubeId: string) => unmuteSong({ data: { youtube_id: youtubeId } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
    },
  });
```

Add imports:
```typescript
import { muteSong, unmuteSong } from "../lib/muted-songs.js";
```

In the JSX, add props to `NowPlayingBar`:
```typescript
  userMutedNowPlaying={
    nowPlaying
      ? (playlist?.muted_youtube_ids?.includes(nowPlaying.youtube_id) ?? false)
      : false
  }
  onMuteSong={(songId) => muteMutation.mutate(songId)}
  onUnmuteSong={(youtubeId) => unmuteMutation.mutate(youtubeId)}
```

**Step 9: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`

**Step 10: Commit**

```bash
git add packages/web/src/components/NowPlayingBar.tsx packages/web/src/routes/_app.tsx
git commit -m "feat(web): replace localStorage mute with DB-backed mute in NowPlayingBar"
```

---

### Task 8: Web — Remove Old localStorage Mute System

**Files:**
- Delete: `packages/web/src/lib/scheduled-song-mutes.ts`
- Modify: `packages/web/src/components/FlagModal.tsx` (if it references scheduled mutes)

**Step 1: Check FlagModal for scheduled mute references**

The FlagModal dispatches `requestMuteUntilNextSong()` from `mute-until-next-event.ts`. This is the flag-to-mute flow and should remain — it's separate from the scheduled mute system.

Check if FlagModal imports anything from `scheduled-song-mutes.ts`. If so, remove those imports.

**Step 2: Search for any remaining references to the old system**

Run a grep for all old references:
```bash
grep -rn "scheduled-song-mutes\|scheduledMutedSongIds\|readScheduledSongMutes\|toggleScheduledSongMute\|removeScheduledSongMute\|SONG_MUTE_SCHEDULE_UPDATED_EVENT\|scheduledMuteActiveRef" packages/web/src/
```

Fix any remaining references found.

**Step 3: Delete the old file**

```bash
rm packages/web/src/lib/scheduled-song-mutes.ts
```

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: Clean — no references to the deleted file remain.

**Step 5: Commit**

```bash
git add -A packages/web/src/lib/scheduled-song-mutes.ts packages/web/src/
git commit -m "refactor(web): remove localStorage scheduled-song-mutes system"
```

---

### Task 9: Verification — End-to-End Test

**No files to modify — manual testing.**

**Step 1: Start both servers**

Run: `pnpm dev`

**Step 2: Test mute flow**

1. Open app in browser at `https://127.0.0.1:3000`
2. Log in as a user
3. Bell-icon a song in the queue → should call server, bell turns yellow
4. Refresh page → bell should still be yellow (persisted in DB)
5. When muted song becomes now-playing → audio auto-mutes, yellow banner shows
6. Tap "unmute" banner → audio resumes, bell clears in queue
7. Check that `localStorage` no longer has `silentiumfm:scheduled-song-mutes`

**Step 3: Test cross-day persistence**

1. Mute a song
2. Check DB: `sqlite3 data/music-player.db "SELECT * FROM user_muted_songs;"`
3. If the same youtube_id is re-added tomorrow, mute should still apply

**Step 4: Test flag + mute interaction**

1. Flag a song (auto-mutes via flag flow)
2. Bell/mute button should be disabled when flagged
3. Unflag → flag mute clears, DB mute state is independent

**Step 5: Final commit**

If any fixes were needed during testing, commit them.
