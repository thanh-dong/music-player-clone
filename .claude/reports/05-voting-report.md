# Voting System — Implementation Report

**Plan:** `.claude/plan/05-voting.md`
**Date:** 2026-02-26
**Branch:** main

---

## Summary

Implemented a full voting system: 3 server routes, 3 web server functions, and a `/voting` page with song grid, filter tabs, and optimistic vote toggling. All 11 server tests pass, typecheck and lint are clean.

---

## Tasks Completed

### Task 1: Add Missing Design Tokens + Shared Types ✅
- Added `--color-red-accent: #e74c3c` to `packages/web/src/styles/app.css` `@theme` block
- `--color-surface-elevated: #282828` was already present from a prior feature
- Added `VoteFilter`, `SongWithVotes`, `VoteToggleResult`, `MyVotesToday` types to `packages/shared/src/types.ts`
- Commit: `ae84ad3` — `feat(shared): add voting types and missing design tokens`

### Task 2: Server — POST /internal/votes/toggle ✅
- Created test file with 6 tests covering: vote cast, unvote toggle, self-vote 403, invalid session 401, missing song_id 400, nonexistent song 404
- Implemented route in `internal.ts` with auth middleware, Zod validation, toggle logic, vote count response
- TDD: tests written first, confirmed failure, then implemented
- Commit: `a090ffb` — `feat(server): add POST /internal/votes/toggle`

### Task 3: Server — POST /internal/votes/songs-today ✅
- Added 3 tests: returns songs with vote_count/user_voted/is_own_song flags, invalid filter 400, invalid session 401
- Implemented route with filter support: hot (vote count desc), rising (recent 30min votes), new (created_at desc), all (vote count desc)
- Added `todayHCM` import
- Commit: `6cb0080` — `feat(server): add POST /internal/votes/songs-today`

### Task 4: Server — POST /internal/votes/my-votes-today ✅
- Added 2 tests: returns count after voting, returns 0 after unvoting
- Implemented route joining votes and songs tables filtered by today's date
- Commit: `86452f9` — `feat(server): add POST /internal/votes/my-votes-today`

### Task 5: Web — Voting Server Functions ✅
- Created `packages/web/src/lib/voting.ts` with 3 server functions: `fetchSongsToday`, `toggleVote`, `fetchMyVotesToday`
- All use `createServerFn` + `forwardToServer` pattern
- Zod input validation on `fetchSongsToday` and `toggleVote`
- Commit: `60e95ac` — `feat(web): add voting server functions`

### Task 6: Web — /voting Route and UI ✅
- Created `packages/web/src/routes/_app/voting.tsx` (nested under `_app` layout)
- Components: VotingPage, VoteHeader, FilterRow, SongGrid, SongCard, VoteButton
- Optimistic updates on vote toggle with error rollback
- All design token values from `designs/screen-4-voting.pen`
- Commit: `7d0f686` — `feat(web): add /voting route with song grid, filter tabs, and vote buttons`

---

## Files Created or Modified

| File | Action |
|---|---|
| `packages/shared/src/types.ts` | Modified — added voting types |
| `packages/web/src/styles/app.css` | Modified — added `--color-red-accent` |
| `packages/server/src/routes/internal.ts` | Modified — added 3 vote routes + todayHCM import |
| `packages/server/src/routes/internal.votes.test.ts` | Created — 11 tests |
| `packages/web/src/lib/voting.ts` | Created — 3 server functions |
| `packages/web/src/routes/_app/voting.tsx` | Created — full voting UI |
| `packages/web/src/components/Sidebar.tsx` | Modified — Biome formatting fix (pre-existing) |
| `packages/web/src/routes/_app/index.tsx` | Modified — Biome formatting fix (pre-existing) |

---

## Deviations from Plan

1. **Route path:** Plan specified `packages/web/src/routes/voting.tsx` with inline sidebar. Changed to `packages/web/src/routes/_app/voting.tsx` to use the existing `_app` layout route which already provides sidebar + auth guard. This matches the established pattern (`_app/add.tsx`, `_app/index.tsx`).

2. **`$surface-elevated` already existed:** Plan expected to add it in Task 1, but it was already in `app.css` from a prior feature. Only `$red-accent` needed to be added.

3. **`VoteFilter` type import removed from `voting.ts`:** Biome's `noUnusedImports` rule flagged it since the Zod enum inlines the values. The type is still used in the route file.

---

## Known Issues / Follow-up Work

1. **Manual smoke test not executed:** Task 7 (smoke test) requires running `pnpm dev` and visiting `/voting` in a browser. All automated checks pass.

2. **No artist column in songs table:** The design shows an artist name under each song title. The `songs` table only stores `title` (from YouTube metadata). Artist display is omitted until the add-song feature populates an artist column.

3. **JetBrains Mono font not loaded:** The design uses JetBrains Mono for vote count numbers. The `font-mono` Tailwind utility maps to the system monospace stack. Loading JetBrains Mono from Google Fonts could be a follow-up.
