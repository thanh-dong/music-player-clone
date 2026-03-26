# Song Flagging — Fix Plan

## Bug Description

Review of the flagging implementation identified three code standard violations in two files:

1. `flags.ts` — Zod schema defined inline inside `.inputValidator()` instead of at module scope (Standard 17 violation)
2. `internal.ts` — `/songs/flag-count` handler missing explicit `Promise<Response>` return type (Standard 1 violation)
3. `internal.ts` — `/songs/flag` handler uses synchronous style `(c): Response =>` while all sibling handlers use `async (c) =>` (style inconsistency)

## Root Cause

All three are code-quality issues introduced during the initial implementation. The subagent did not consistently apply all 20 code standards across every file.

## Design Reference

No design file — these are pure code fixes with no UI changes.

## Fix Tasks

### Task 1: Extract module-scoped Zod schema in `flags.ts`

**File**: `packages/web/src/lib/flags.ts`

**Change**: Extract the inline `z.object({ song_id, reason })` from inside `.inputValidator()` to a named `const flagSongInputSchema` at module scope before the `createServerFn()` call.

**Expected result**: `flagSongInputSchema` is declared at module scope and referenced in `.inputValidator(flagSongInputSchema)`. No functional change.

### Task 2: Add explicit return type to `/songs/flag-count` handler

**File**: `packages/server/src/routes/internal.ts`

**Change**: Add `: Promise<Response>` return type annotation to the `app.post("/songs/flag-count", async (c) =>` handler.

**Expected result**: `app.post("/songs/flag-count", async (c): Promise<Response> => {` — matches the explicit return type style of sibling handlers.

### Task 3: Make `/songs/flag` handler async for style consistency

**File**: `packages/server/src/routes/internal.ts`

**Change**: Change `app.post("/songs/flag", (c): Response => {` to `app.post("/songs/flag", async (c): Promise<Response> => {`. No logic changes needed since all DB operations are synchronous — this is a style-only change.

**Expected result**: Both flag handlers use `async (c): Promise<Response> =>` consistently with sibling handlers.

## Verification Steps

1. `pnpm -r typecheck` — no new type errors
2. `pnpm -r lint` — no new lint warnings
3. Confirm `flagSongInputSchema` appears before `createServerFn()` in `flags.ts`
4. Confirm both `/songs/flag` and `/songs/flag-count` have `Promise<Response>` return types
