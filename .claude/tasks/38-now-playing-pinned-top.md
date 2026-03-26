# Task 38 — Now Playing Pinned to Top of Queue

**Phase:** 5 — Playback Controls
**Depends on:** —
**Branch:** `feat/38-now-playing-pinned-top`

---

## Goal

Pin the currently playing song to the top of the playlist queue, regardless of its vote count. The now-playing song displays a spinning disc icon instead of a rank number, with a subtle separator dividing it from the numbered queue below. Other songs are numbered 1, 2, 3... starting after the separator.

---

## UI: Playlist Queue (`PlaylistQueueSection.tsx`)

### Current behavior
- Songs sorted by vote count (descending)
- Now-playing song stays at its vote-ranked position
- Shows spinning Disc3 icon + "NOW PLAYING" badge + green left border

### New behavior
- Now-playing song always renders first in the list, regardless of vote count
- Spinning Disc3 icon (already exists) — no rank number shown
- Green accent styling retained (left border + faint green background + "NOW PLAYING" badge)
- A **thin horizontal divider** separates the now-playing row from the rest of the queue
- Remaining songs numbered 1, 2, 3... sorted by vote count (excluding the now-playing song)
- When no song is playing, queue renders as today (1, 2, 3... by votes)

### Implementation approach
- In `PlaylistQueueSection.tsx`, split the sorted songs array:
  1. Find the now-playing song (match by `song.id === nowPlayingId`)
  2. Render it first (pinned)
  3. Render a divider (`<div className="border-t border-border mx-3" />` or similar)
  4. Render remaining songs with rank starting at 1
- No server changes needed — this is purely a client-side sort/render change

---

## Files to Modify

1. `packages/web/src/components/PlaylistQueueSection.tsx` — Split now-playing from queue, render pinned + divider + numbered rest

---

## Acceptance Criteria

- [ ] Currently playing song always appears at position #1 (top of the queue list)
- [ ] Now-playing row shows spinning disc icon instead of a rank number
- [ ] A subtle divider line separates now-playing from the rest of the queue
- [ ] Songs below the divider are numbered 1, 2, 3... by vote count, excluding the now-playing song
- [ ] When no song is playing, queue renders normally (numbered by votes)
- [ ] Admin click-to-play still works on any row (including the pinned now-playing row)
- [ ] Real-time updates (votes, song changes) correctly re-sort the queue below the divider
