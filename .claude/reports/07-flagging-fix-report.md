# Song Flagging — Fix Report

## Bug Description

Three code standard violations identified in the post-implementation review:

1. `flags.ts` — Zod schema defined inline inside `.inputValidator()` (Standard 17: module-scoped Zod schemas)
2. `internal.ts` — `/songs/flag-count` handler missing explicit `Promise<Response>` return type (Standard 1)
3. `internal.ts` — `/songs/flag` handler synchronous style while all sibling handlers use `async` (style consistency)

## Root Cause

The flagging subagent applied most code standards but missed these three in the initial implementation pass.

## Fix Tasks Completed

| Task | File | Change | Status |
|---|---|---|---|
| Extract module-scoped Zod schema | `packages/web/src/lib/flags.ts` | Extracted inline `z.object(...)` to `const flagSongInputSchema` at module scope | ✅ |
| Add return type to flag-count handler | `packages/server/src/routes/internal.ts` | Added `: Promise<Response>` to `/songs/flag-count` handler | ✅ |
| Make flag handler async | `packages/server/src/routes/internal.ts` | Changed `(c): Response =>` to `async (c): Promise<Response> =>` on `/songs/flag` | ✅ |

## Files Modified

- `packages/web/src/lib/flags.ts` — `flagSongInputSchema` now at module scope
- `packages/server/src/routes/internal.ts` — both flag handlers now have explicit `Promise<Response>` return types and use `async`

## Design Fidelity Notes

No UI changes — these were pure code-quality fixes.

## Verification Results

- `pnpm -r typecheck` — ✅ no errors (all 3 packages pass)
- `pnpm -r lint` — ✅ no warnings (all 3 packages clean)

## Remaining Issues

The following issues from the original review remain open (not addressed in this fix — deferred per their documented priority):

- **Issue 1**: Playlist `isOwnSong` uses display name comparison (best-effort; server guards with 403)
- **Issue 2**: `userFlagged` state lost on reload for playlist
- **Issue 3**: Integration test coverage is minimal
- **Issue 4**: `flag-count` route and `FlagCount` type are unused (defer to admin UI task)
- **Issue 6**: `flagSong` error propagation gap for "Not authenticated" in `onError`
- **Issue 7**: SQL injection note (informational, safe by construction)
- **Issue 8**: `FlagCount` type duplicates shape of `MyVotesToday` (defer to Task 09)
- **Issue 11**: `PlaylistTableHead` has no dedicated column for flag action
