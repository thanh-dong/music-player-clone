# Implementation Report: Add Songs to Queue from History

## Tasks Completed

### Task 1: Add per-song mutation + button to `SongRow` ✅

All 9 steps from the plan executed successfully in a single session:

1. Read current file — confirmed structure and existing imports
2. Updated imports — added `Check`, `Loader2`, `Plus` to lucide-react; added `useMutation`, `useQuery`; added `TodayCount`, `DAILY_SONG_LIMIT` from shared; added `addSong`, `getTodayCount` from `lib/songs.js`
3. Lifted `getTodayCount` query into `SnapshotPanel` — added `useQuery<TodayCount>` with 30s staleTime, computed `isAtLimit`, passed it down to each `SongRow`
4. Updated `SongRowProps` interface — added `isAtLimit: boolean`
5. Rewrote `SongRow` — added mutation state (`showSuccess`, `addError`), `useMutation` calling `addSong`, button with spinner/check/plus states, error message below row
6. Verified `DAILY_SONG_LIMIT` exists in `packages/shared/src/constants.ts` (line 12) ✅
7. Ran typecheck — pre-existing test-file errors only (vitest/testing-library missing types), no new errors in `history.tsx`
8. Ran `pnpm lint:fix` — fixed 2 formatting issues (long `<img>` tag line-wrapped by Biome)
9. No commit requested

## Deviations from Plan

None. Implementation matches the plan exactly.

## Design Fidelity Notes

No `.pen` design file referenced in the plan. The button style (`bg-surface-hover`, `text-text-secondary`, hover/disabled states) follows the existing design system tokens used throughout the codebase.

## Files Modified

- `packages/web/src/routes/_app/history.tsx` — added imports, lifted daily-count query into `SnapshotPanel`, added `isAtLimit` prop to `SongRow`, rewrote `SongRow` with add-to-queue button and mutation logic

## Known Issues / Follow-up

- Pre-existing typecheck failures in `@music-player/shared` and `@music-player/web` test files (missing vitest/testing-library type declarations) — unrelated to this feature
- Manual verification checklist (from plan) requires a running dev environment to confirm UX behavior
