# Fix Plan: Add "Add All" Button for Admin Role on History Page

## Bug Description
The history page has per-song "Add to Queue" buttons but no bulk "Add All" button. Admins should be able to add all songs from a history snapshot to the queue in one click.

## Root Cause
Not a bug — this is a new feature addition. The `SnapshotPanel` component only renders individual `SongRow` buttons. It needs an "Add All" button in the header that is:
1. Visible only to admins (`user.is_admin === true`)
2. Sequentially calls `addSong` for every song in the snapshot
3. Shows progress state (pending/done/error) during bulk add

## Design Reference
No `.pen` design file for this feature. Button style follows existing design system tokens:
- Same style as the per-song `+` button but with a label: `bg-surface-hover text-text-secondary hover:bg-white/10`
- Or a more prominent variant with `bg-green-accent/10 text-green-accent hover:bg-green-accent/20` to distinguish it as a bulk action

## Fix Tasks

### Task 1: Expose `isAdmin` to `SnapshotPanel` via `HistoryPage`

**File:** `packages/web/src/routes/_app/history.tsx`

- In `HistoryPage`, read `user` from route context: `const { user } = Route.useRouteContext();`
- Derive `isAdmin = user?.is_admin ?? false`
- Pass `isAdmin` down through `SnapshotPanel` props
- Update `SnapshotPanelProps` to include `isAdmin: boolean`
- Update the `<SnapshotPanel date={selectedDate} />` call to include `isAdmin={isAdmin}`

### Task 2: Add "Add All" button to `SnapshotPanel` header

**File:** `packages/web/src/routes/_app/history.tsx`

- Add new state in `SnapshotPanel`:
  - `addAllPending: boolean` — true while any sequential add is in-flight
  - `addAllDone: boolean` — true briefly after all adds complete (resets after 2s)
  - `addAllError: string | null` — error message if any add fails
- Add new imports: `ListPlus` from `lucide-react`
- Add `AddAllButton` logic inside `SnapshotPanel` (inline, not a separate component):
  - Click handler: iterate `snapshot.songs`, call `addSong` sequentially (await each), catch errors
  - Button disabled when: `addAllPending`, or `snapshot.songs.length === 0`
  - Admins are NOT limited by `isAtLimit` — skip the check for this button
- Render button in the `SnapshotPanel` header row (right side, next to song count) only when `isAdmin` is true
- Button visual states:
  - Idle: `<ListPlus size={14} />` + "Add All" label
  - Pending: `<Loader2 size={14} className="animate-spin" />` + "Adding..."
  - Done: `<Check size={14} />` + "Done" (resets after 2s)
- Show error message below header if `addAllError` is set
- Invalidate `["songs", "today-count"]` query after bulk add via `useQueryClient`

## Verification Steps

1. `pnpm -r typecheck` — no new errors
2. `pnpm -r lint` — no lint issues
3. Manual: admin user sees "Add All" button in snapshot header
4. Manual: non-admin user does NOT see the button
5. Manual: clicking "Add All" adds all songs, shows spinner, then check + "Done"
6. Manual: if a song fails (e.g., already queued), error shows below header
