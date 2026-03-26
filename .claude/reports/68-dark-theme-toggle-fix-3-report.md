# Fix Report: CI Failures After Dark Theme Toggle

## Bug Description
CI pipeline failing with 7 test failures and 1 lint error after dark theme toggle implementation.

## Root Causes & Fixes

### 1. `useTheme` crashes in jsdom (3 failures in `-radio.test.tsx`)
- **Root cause**: `getInitialTheme()` calls `window.matchMedia()` which doesn't exist in jsdom
- **Fix**: Added `typeof window.matchMedia === "function"` guard before calling matchMedia
- **File**: `packages/web/src/hooks/useTheme.ts`

### 2. Doodle.test.tsx expects lottie-mock (3 failures)
- **Root cause**: `Doodle` component was refactored to async-load animation data via `fetch()`. On initial render, animationData is null so placeholder renders instead of Lottie. The mock never fires.
- **Fix**: Updated tests to assert against the placeholder div via `[aria-hidden='true']`
- **File**: `packages/web/src/components/Doodle.test.tsx`

### 3. PlaylistQueueSection empty state text mismatch (1 failure)
- **Root cause**: Component text changed to "No songs in the queue yet" but test still expected old text
- **Fix**: Updated test assertion to match current text
- **File**: `packages/web/src/components/PlaylistQueueSection.test.tsx`

### 4. Lint errors
- **Root cause**: Unused `getAppState` import in voice-bot.test.ts; formatting drift in PlaylistQueueSection.tsx
- **Fix**: Removed unused import; ran lint:fix
- **Files**: `packages/server/src/lib/voice-bot.test.ts`, `packages/web/src/components/PlaylistQueueSection.tsx`

## Files Modified
- `packages/web/src/hooks/useTheme.ts`
- `packages/web/src/components/Doodle.test.tsx`
- `packages/web/src/components/PlaylistQueueSection.test.tsx`
- `packages/web/src/components/PlaylistQueueSection.tsx`
- `packages/server/src/lib/voice-bot.test.ts`

## Verification Results
- **Lint**: all packages pass, 0 errors
- **Tests**: 18 test files passed, 117/117 tests green
- **Typecheck**: web and shared pass (server has pre-existing msedge-tts type error, unrelated)
