# Now Playing Pinned to Top of Queue — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Pin the currently playing song to position #1 in the playlist queue with a divider separating it from the vote-sorted queue below.

**Architecture:** Purely client-side render change in `PlaylistQueueSection.tsx`. Split the sorted songs array into now-playing + rest, render the now-playing row first with a divider, then render remaining songs numbered 1, 2, 3. No server changes needed.

**Tech Stack:** React 19, TanStack Query, Framer Motion, Tailwind v4, lucide-react

---

### Task 1: Split now-playing song from queue in render logic

**Files:**
- Modify: `packages/web/src/components/PlaylistQueueSection.tsx:108-110`

**Step 1: Replace the sorting logic to separate now-playing from the rest**

In `PlaylistQueueSection`, find the current sorting block (lines 108-109):

```typescript
// Sort songs by vote count descending for display
const sortedSongs = [...data.songs].sort((a, b) => b.vote_count - a.vote_count);
```

Replace with:

```typescript
// Split now-playing from queue, sort rest by vote count descending
const allSorted = [...data.songs].sort((a, b) => b.vote_count - a.vote_count);
const nowPlayingId = nowPlaying?.id ?? null;
const nowPlayingSong = nowPlayingId !== null ? allSorted.find((s) => s.id === nowPlayingId) : null;
const queueSongs = nowPlayingSong ? allSorted.filter((s) => s.id !== nowPlayingId) : allSorted;
```

This creates two lists:
- `nowPlayingSong`: the single pinned song (or `null` if nothing is playing)
- `queueSongs`: remaining songs sorted by votes, numbered 1, 2, 3...

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

---

### Task 2: Render pinned now-playing row + divider + numbered queue

**Files:**
- Modify: `packages/web/src/components/PlaylistQueueSection.tsx:151-187`

**Step 1: Replace the songs list rendering block**

Find the current rendering block (lines 151-187, the `{/* Songs list with animation */}` section). Replace with:

```tsx
{/* Songs list with animation */}
{allSorted.length === 0 ? (
  <p className="py-4 text-center text-sm text-text-muted">
    No songs in today's playlist yet. Add songs to get started!
  </p>
) : (
  <div className="flex flex-col gap-0.5 overflow-y-auto">
    <AnimatePresence initial={false}>
      {/* Pinned now-playing row */}
      {nowPlayingSong && (
        <motion.div
          key={nowPlayingSong.id}
          layoutId={String(nowPlayingSong.id)}
          layout
          transition={{ duration: 0.3, ease: "easeInOut" }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <PlaylistQueueRow
            song={nowPlayingSong}
            rank={0}
            isOwnSong={nowPlayingSong.added_by === userId}
            userVoted={nowPlayingSong.user_voted}
            isAdmin={isAdmin}
            userFlagged={nowPlayingSong.user_flagged}
            isPlayPending={pendingSongId === nowPlayingSong.id}
            isNowPlaying={true}
            onPlay={isAdmin ? handlePlaySong : undefined}
            onVote={(songId) => voteMutation.mutate(songId)}
            onFlag={(songId, reason) => flagMutation.mutate({ song_id: songId, reason })}
            onUnflag={(songId) => unflagMutation.mutate({ song_id: songId })}
          />
        </motion.div>
      )}
    </AnimatePresence>

    {/* Divider between now-playing and queue */}
    {nowPlayingSong && queueSongs.length > 0 && (
      <div className="mx-3 my-1 h-px bg-border" />
    )}

    {/* Numbered queue */}
    <AnimatePresence initial={false}>
      {queueSongs.map((song, index) => (
        <motion.div
          key={song.id}
          layoutId={String(song.id)}
          layout
          transition={{ duration: 0.3, ease: "easeInOut" }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <PlaylistQueueRow
            song={song}
            rank={index + 1}
            isOwnSong={song.added_by === userId}
            userVoted={song.user_voted}
            isAdmin={isAdmin}
            userFlagged={song.user_flagged}
            isPlayPending={pendingSongId === song.id}
            isNowPlaying={false}
            onPlay={isAdmin ? handlePlaySong : undefined}
            onVote={(songId) => voteMutation.mutate(songId)}
            onFlag={(songId, reason) => flagMutation.mutate({ song_id: songId, reason })}
            onUnflag={(songId) => unflagMutation.mutate({ song_id: songId })}
          />
        </motion.div>
      ))}
    </AnimatePresence>
  </div>
)}
```

Key details:
- `nowPlayingSong` renders first with `rank={0}` (unused — `PlaylistQueueRow` shows Disc3 icon when `isNowPlaying` is true)
- Divider only renders when there's both a now-playing song AND remaining queue songs
- `queueSongs` uses `index + 1` for rank numbering (1, 2, 3...)
- `isNowPlaying` is hardcoded `true` for the pinned row and `false` for queue rows (since the now-playing song is already extracted)

**Step 2: Also update the empty check**

The empty state check previously used `sortedSongs.length === 0`. Now it uses `allSorted.length === 0` (which we already changed above). Verify this is correct in the replacement.

**Step 3: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 4: Commit**

```bash
git add packages/web/src/components/PlaylistQueueSection.tsx
git commit -m "feat: pin now-playing song to top of playlist queue

Split the queue rendering: now-playing song pinned at top with disc icon,
divider, then remaining songs numbered 1, 2, 3 by vote count."
```

---

### Task 3: Visual verification

**Step 1: Start dev servers**

Run: `pnpm dev`

**Step 2: Verify acceptance criteria manually**

Open `http://localhost:3000` in browser. Check:

1. **No song playing:** Queue shows numbered songs (1, 2, 3...) sorted by votes — same as before
2. **Song playing:** Now-playing song appears at top with spinning disc icon + "NOW PLAYING" badge + green left border
3. **Divider visible:** Thin horizontal line separates now-playing from the rest
4. **Queue numbering:** Songs below divider numbered 1, 2, 3... (not skipping the now-playing song's old position)
5. **Admin click-to-play:** Click a different song in the queue → it becomes the new now-playing and moves to top
6. **Voting:** Vote on a queue song → queue re-sorts correctly below divider, now-playing stays pinned at top
7. **Real-time updates:** When another user votes, queue below divider re-sorts while now-playing stays pinned

**Step 3: Final lint check**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors
