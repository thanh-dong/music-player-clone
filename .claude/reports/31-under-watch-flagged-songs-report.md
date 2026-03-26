# Implementation Report: Under Watch — Flagged Songs Early Visibility

**Plan file:** `.claude/plan/31-under-watch-flagged-songs.md`
**Branch:** `feat/31-under-watch-flagged-songs`
**Date:** 2026-03-02

---

## Tasks Completed

### Task 1: Add `status` to `FlaggedSong` type ✅
- **File modified:** `packages/shared/src/types.ts`
- Added `status: string` as final field to `FlaggedSong` interface
- Commit: `5c6cbc6` — `feat(shared): add status field to FlaggedSong type`

### Task 2: Update server — extend `/admin/flagged/list` to include under-watch songs ✅
- **Files modified:** `packages/server/src/routes/internal.ts`, `packages/server/src/routes/internal.flagged.test.ts`
- SQL query updated: added `s.status` to SELECT, `LEFT JOIN flags → INNER JOIN flags`, `WHERE status IN ('suspended', 'active')`
- Inline type cast and row mapping updated to include `status`
- `/admin/flagged/resolve` guard relaxed: now allows both `'suspended'` and `'active'` songs
- `/admin/flagged/bulk-resolve` guard relaxed: same
- Tests added/updated; all 12 flagged-endpoint tests pass
- Commit: `9e8eed5` — `feat(server): extend flagged/list to include under-watch songs, relax resolve guards`

### Task 3: Update the UI — split sections and add status badge ✅
- **File modified:** `packages/web/src/routes/_app/admin/flagged.tsx`
- Status badge added to `FlaggedSongRow` next to title (red "Suspended" / amber "Watching")
- `suspendedSongs` and `underWatchSongs` arrays derived from `filtered` after `applyFilters`
- Header badge updated to `{suspendedSongs.length} suspended`
- Single list replaced with two `bg-surface` sections: "Suspended" (with FilterBar + BulkActionBar) and "Under Watch"
- Commit: `ede9e13` — `feat(web): split flagged songs into Suspended and Under Watch sections`

### Task 4: Final verification ✅
- Feature-specific tests: **12 pass, 0 fail** (flagged, flagged-bulk, flagged-detail)
- Typecheck: all 3 packages pass
- Lint: clean (103 files, 0 issues)

---

## Deviations from Plan

None. All implementation steps followed the plan exactly.

---

## Design Fidelity Notes

This feature has no corresponding `.pen` design file (admin-only feature not in the main design screens). The UI follows existing admin page patterns with Tailwind v4 classes as specified in the plan.

---

## Files Created or Modified

| File | Change |
|---|---|
| `packages/shared/src/types.ts` | Added `status: string` to `FlaggedSong` |
| `packages/server/src/routes/internal.ts` | Updated SQL query, inline types, resolve guards |
| `packages/server/src/routes/internal.flagged.test.ts` | Added/updated tests |
| `packages/web/src/routes/_app/admin/flagged.tsx` | Badge, split arrays, two-section layout |
| `.claude/reports/31-under-watch-flagged-songs-report.md` | This report |

---

## Known Issues / Follow-up

- **Pre-existing test failures (unrelated):** Running the full server test suite shows 21 pre-existing failures caused by a Socket.IO / Bun test environment incompatibility (`io.bind is not a function` in `songs.test.ts` which cascades to other test files). These failures existed before this feature and are not introduced by it. Feature-specific tests all pass in isolation.
