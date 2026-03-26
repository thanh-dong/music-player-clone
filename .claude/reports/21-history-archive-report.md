# Song History & Archive Browser - Implementation Report

## Summary

Successfully implemented a read-only `/history` page that lets users browse past daily playlists. Users can select any archived date from a scrollable list to see that day's ranked songs with vote counts and who added them. No voting or flagging controls are present on the archive view.

## Tasks Completed

### Task 1: Add shared types
- Added `HistoryDate`, `HistorySong`, `HistorySnapshot` interfaces to `packages/shared/src/types.ts`
- Added `HISTORY_DATES_LIMIT = 30` to `packages/shared/src/constants.ts`
- No changes needed to `index.ts` — wildcard re-exports already cover new symbols

### Task 2: Server routes
- Added `POST /internal/history/dates` to `packages/server/src/routes/internal.ts` — returns archived dates sorted most recent first, limited to 30, with `song_count` and `top_song_title` per date
- Added `POST /internal/history/date` to `packages/server/src/routes/internal.ts` — accepts a YYYY-MM-DD date, validates format with Zod regex, returns the parsed snapshot as ranked `HistorySong[]`, or 404 if not found
- Created `packages/server/src/routes/internal.history.test.ts` with 7 tests covering both endpoints (sorted order, counts, empty state, snapshot shape, 404, 400 missing, 400 invalid format)
- All 7 tests pass

### Task 3: Web server functions
- Created `packages/web/src/lib/history.ts` with `fetchHistoryDates` (no input) and `fetchHistorySnapshot` (input: `{ date: string }`) following the `createServerFn → getCookie → forwardToServer` pattern

### Task 4: History route page
- Created `packages/web/src/routes/_app/history.tsx` with components: `HistoryPage`, `DateList`, `DateItem`, `SnapshotPanel`, `SongRow`, `EmptyPanel`, `SnapshotPanelPending`
- Two-column layout: `w-64` date list on left, flexible snapshot panel on right
- `useSuspenseQuery` with `staleTime: 60_000` for dates, `staleTime: Number.POSITIVE_INFINITY` for snapshots (immutable archive data)
- Defaults to most recent archived date on load

### Task 5: Sidebar nav item
- Added `History` icon import from `lucide-react` to `packages/web/src/components/Sidebar.tsx`
- Added `{ icon: History, label: "History", to: "/history" }` after Leaderboard, before admin-only items
- No `adminOnly` flag — accessible to all authenticated users

## Post-Review Fixes

Two issues caught in the final code review and fixed in a single follow-up commit:

1. **`err` → `error` consistency** — The `/history/date` route used `err` and `if (!data) return err`, deviating from the 25+ other instances in `internal.ts` that use `error` and `if (error) return error`. Standardized to match.

2. **Loading waterfall** — `SnapshotPanel` used `useSuspenseQuery` but was rendered inside a parent that also suspended (dates query). Without a local boundary, both suspended to the route `pendingComponent`, causing a waterfall. Wrapped `SnapshotPanel` in a `<Suspense fallback={<SnapshotPanelPending />}>` boundary so the date list renders immediately while the snapshot loads independently.

## Deviations from Plan

None. All five tasks were implemented exactly as planned.

## Files Created or Modified

| Action | File |
|--------|------|
| Modified | `packages/shared/src/types.ts` |
| Modified | `packages/shared/src/constants.ts` |
| Modified | `packages/server/src/routes/internal.ts` |
| Created | `packages/server/src/routes/internal.history.test.ts` |
| Created | `packages/web/src/lib/history.ts` |
| Created | `packages/web/src/routes/_app/history.tsx` |
| Modified | `packages/web/src/components/Sidebar.tsx` |

## Known Issues / Follow-up

- None. All 7 tests pass, typecheck and lint clean across all packages.
