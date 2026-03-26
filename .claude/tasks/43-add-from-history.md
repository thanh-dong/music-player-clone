# Task 43: Add Songs to Queue from History

## Goal

Allow users to re-add previously played songs directly from the History page by clicking an "Add to Queue" button on each song row.

## Background

The History page (`/history`) shows archived daily snapshots. Each `HistorySong` entry has `youtube_id`, `title`, `thumbnail_url`, `added_by_name`, and `vote_count`. The existing `addSong` server function already handles all validation (blacklist, duplicate, daily limit, genre check) and side effects (points, achievements, Socket.IO broadcast).

## Approach

Reuse the existing `addSong` server function by constructing the YouTube URL from `youtube_id`:
```
https://youtube.com/watch?v=${youtube_id}
```

No backend changes required. All validation and side effects are inherited automatically.

## UI Specification

### `SongRow` component in `history.tsx`

Add a `+` button at the far right of each row:

- **Idle:** `Plus` icon (lucide-react), subtle styling consistent with dark surface theme
- **Loading:** `Loader2` icon with `animate-spin` while mutation is pending for that song
- **Success:** `Check` icon for ~2 seconds, then reset to idle
- **Error:** inline error message below the row (red text, small)
- **Disabled when:** mutation is pending OR user is at daily limit

### Daily limit awareness

Use `getTodayCount` query (already exists in `songs.ts`) to check if user is at limit. Disable all `+` buttons when `isAtLimit` is true.

## Files to Change

- `packages/web/src/routes/_app/history.tsx` — add button to `SongRow`, add mutation logic, add `getTodayCount` query

## Files to Reference

- `packages/web/src/components/AddSongSection.tsx` — pattern for `addSong` mutation and `getTodayCount` usage
- `packages/web/src/lib/songs.ts` — `addSong` and `getTodayCount` server functions
- `packages/shared/src/types.ts` — `HistorySong` type

## Acceptance Criteria

- [ ] Each song row in history snapshot has a `+` button visible at all times
- [ ] Clicking `+` calls `addSong` with the constructed YouTube URL
- [ ] Button shows spinner while pending, checkmark on success (resets after 2s)
- [ ] Error message shown inline on failure (duplicate, blacklisted, at limit, etc.)
- [ ] Button is disabled when user is at daily limit
- [ ] All existing history page functionality unchanged
- [ ] No TypeScript errors, no lint errors
