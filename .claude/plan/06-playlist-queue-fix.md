# Fix Plan: 06-playlist-queue — Overflow Scroll on Song List

**Bug description:** The playlist song list does not scroll when content overflows. The design specifies `clip: true` and `height: fill_container` on the `songsList` node, meaning the list should fill remaining vertical space and scroll independently while the header and table head remain fixed above.

**Root cause:** The song list container in `playlist.tsx` has no height constraint or overflow behavior. It renders as a plain `flex flex-col gap-0.5` div that grows unbounded, pushing all overflow into the parent `<main>` scroller. The design intent is for the song list to scroll within its own region.

## Design Reference

- **Design file:** `designs/screen-2-playlist-queue.pen`
- **Screen node:** `seXbB` (Screen 2 - Playlist Queue)
- **Relevant nodes:**
  - `sOUjg` (main2): `layout: vertical`, `gap: 24`, `height: fill_container`, `padding: [32, 40]`
  - `SoyQf` (songsList): `clip: true`, `height: fill_container`, `gap: 2`, `layout: vertical`

## Fix Tasks

### Task 1: Add overflow scroll to song list container

**File:** `packages/web/src/routes/_app/playlist.tsx`

**Changes:**

1. The outer wrapper around the table (currently `<div className="flex flex-col">`) needs `flex-1 min-h-0` so it fills remaining space and allows children to shrink below their content size.

2. The inner song list div (currently `<div className="flex flex-col gap-0.5">`) needs `overflow-y-auto flex-1` so it scrolls when content overflows.

**Before:**
```tsx
<div className="flex flex-col">
  <PlaylistTableHead />
  <div className="my-2 h-px w-full bg-border" />
  <div className="flex flex-col gap-0.5">
    {data.songs.map((song) => (
      <PlaylistRow key={song.id} song={song} />
    ))}
  </div>
</div>
```

**After:**
```tsx
<div className="flex min-h-0 flex-1 flex-col">
  <PlaylistTableHead />
  <div className="my-2 h-px w-full bg-border" />
  <div className="flex flex-1 flex-col gap-0.5 overflow-y-auto">
    {data.songs.map((song) => (
      <PlaylistRow key={song.id} song={song} />
    ))}
  </div>
</div>
```

**Expected result:** The header and table head stay pinned at the top. The song list fills remaining vertical space and scrolls independently when there are many songs.

## Verification

1. `pnpm -r typecheck` — must pass
2. `pnpm -r lint` — must pass
3. Visual: with many songs, the list scrolls within its container; header stays fixed
