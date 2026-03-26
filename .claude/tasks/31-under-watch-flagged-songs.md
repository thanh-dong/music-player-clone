# Task 31 — Under Watch: Flagged Songs Early Visibility

**Phase:** 5 — Polish & Admin
**Depends on:** —
**Branch:** `feat/31-under-watch-flagged-songs`

---

## Goal

Extend the Suspended Songs admin page to show flagged-but-active songs in a separate "Under Watch" section below the existing "Suspended" section. Admins can monitor early flag activity and intervene (remove or reinstate/clear flags) before auto-suspension triggers at 5 flags (`FLAG_THRESHOLD`). The existing `minFlags` filter applies to both sections.

---

## Server Changes

### `POST /admin/flagged/list` (`packages/server/src/routes/internal.ts`)

- Extend the SQL query WHERE clause from `status = 'suspended'` to `status IN ('suspended', 'active')`, but only include active songs that have at least one flag in the `flags` table (the JOIN + GROUP BY already handles this).
- Add `status` field to the returned row data so the UI can split into sections.
- Update the `FlaggedSong` type in `packages/shared/src/types.ts` to include `status: string`.

No changes needed to `/admin/flagged/resolve` or `/admin/flagged/bulk-resolve` — they already operate on any song by ID.

---

## UI: Admin Flagged Page (`/admin/flagged`)

**File:** `packages/web/src/routes/_app/admin/flagged.tsx`

### Section Split
- After fetching, split the filtered list into two arrays:
  - `suspended`: songs where `status === 'suspended'`
  - `underWatch`: songs where `status === 'active'` and `flag_count >= minFlags`
- Render two sections:
  1. **"Suspended (N)"** — existing behavior, red/destructive heading
  2. **"Under Watch (N)"** — below suspended, amber/yellow heading

### `FlaggedSongRow`
- Add a status badge next to the song title:
  - `'suspended'` → red badge "Suspended"
  - `'active'` → yellow/amber badge "Watching"
- All existing actions (reinstate, remove, bulk) remain unchanged

### `FilterBar`
- No changes — `minFlags` filter naturally applies to both sections

### Empty States
- If suspended section is empty: show existing empty state
- If under watch section is empty: show a subtle "No songs under watch" message

---

## Acceptance Criteria

- [ ] Active songs with at least one flag appear in the "Under Watch" section
- [ ] Suspended songs still appear in the "Suspended" section (unchanged behavior)
- [ ] `minFlags` filter applies to both sections
- [ ] Each section header shows the count of songs in that section
- [ ] "Under Watch" songs have a yellow/amber "Watching" badge; suspended songs have a red "Suspended" badge
- [ ] Admins can reinstate (clear flags, restore to active) an "Under Watch" song
- [ ] Admins can remove permanently (blacklist) an "Under Watch" song
- [ ] Bulk actions work for songs in either section
- [ ] `FlaggedSong` type includes `status` field
- [ ] No regressions on existing suspended songs functionality
