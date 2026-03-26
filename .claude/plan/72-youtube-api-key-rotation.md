# Plan: YouTube API Key Rotation (#72)

## Overview

Add support for multiple YouTube API keys with automatic rotation when quota is exceeded. Reactive strategy: try current key → on `quotaExceeded` → mark exhausted → rotate → retry.

## Steps

### Step 1: Parse multi-key env var in config.ts

**File:** `packages/server/src/lib/config.ts`

- Add `YOUTUBE_API_KEYS` export: parse `process.env.YOUTUBE_API_KEYS` as comma-separated list
- Fall back to existing `YOUTUBE_API_KEY` (singular) for backward compatibility
- Filter out empty strings after splitting
- Result: `string[]` of available keys

```typescript
export const YOUTUBE_API_KEYS: string[] = (() => {
  const multi = process.env.YOUTUBE_API_KEYS;
  if (multi) {
    return multi.split(",").map(k => k.trim()).filter(Boolean);
  }
  const single = process.env.YOUTUBE_API_KEY ?? "";
  return single ? [single] : [];
})();
```

### Step 2: Create key rotation manager in youtube.ts

**File:** `packages/server/src/lib/youtube.ts`

Replace the simple `getApiKey()` with a rotation-aware key manager:

- **State:** `activeKeys: string[]` (initialized from `YOUTUBE_API_KEYS`), `exhaustedKeys: Set<string>`, `currentIndex: number`
- **`getApiKey()`** — returns `activeKeys[currentIndex]` or `""` if all exhausted. Existing signature preserved.
- **`markKeyExhausted(key: string)`** — adds key to `exhaustedKeys` set, advances `currentIndex` to next non-exhausted key
- **`hasAvailableKeys()`** — returns `exhaustedKeys.size < activeKeys.length`
- **`resetApiKeys()`** — clears `exhaustedKeys`, resets `currentIndex` to 0

Keep the module-level state simple (in-memory, resets on server restart).

### Step 3: Add `withKeyRotation` retry helper

**File:** `packages/server/src/lib/youtube.ts`

Create a generic retry wrapper that consumers can use:

```typescript
export async function withKeyRotation<T>(
  fn: (apiKey: string) => Promise<T>,
  isQuotaError: (error: unknown) => boolean,
): Promise<T> {
  const maxRetries = activeKeys.length;
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const key = getApiKey();
    if (!key) break;
    try {
      return await fn(key);
    } catch (err) {
      if (isQuotaError(err) && hasAvailableKeys()) {
        markKeyExhausted(key);
        continue;
      }
      throw err;
    }
  }
  // All keys exhausted — throw quota error (caller provides message)
  throw new Error("API quota exceeded");
}
```

### Step 4: Update youtube-search.ts to use rotation

**File:** `packages/server/src/lib/youtube-search.ts`

- Import `withKeyRotation`, `markKeyExhausted` from `youtube.js`
- In `searchYouTubeVideos`: wrap the search fetch in `withKeyRotation`
- In `fetchDurationsByVideoId`: wrap the duration fetch similarly (or handle gracefully since it's a secondary call)
- The quota error check: response status !ok AND `json.error.errors[0].reason === "quotaExceeded"`

Key change: instead of getting the key at the top, pass it as a parameter from the retry wrapper.

### Step 5: Update youtube-metadata.ts to use rotation

**File:** `packages/server/src/lib/youtube-metadata.ts`

- Import `withKeyRotation` from `youtube.js`
- In `fetchViaDataApi`: wrap the fetch in `withKeyRotation`
- The oEmbed fallback is free (no API key) — no changes needed there
- Handle the case where Data API returns !ok with quota error (currently returns `null`, needs to throw so rotation can catch it)

### Step 6: Update fetchPlaylistVideoIds to use rotation

**File:** `packages/server/src/lib/youtube.ts`

- The playlist fetcher has a pagination loop, so rotation needs to work *within* the loop
- On `quotaExceeded` for a page fetch: `markKeyExhausted(key)`, get new key, retry that page
- Add inner retry loop per page fetch (max retries = number of keys)

### Step 7: Update .env.example

**File:** `.env.example`

- Add `YOUTUBE_API_KEYS` with comment explaining comma-separated format
- Keep existing `YOUTUBE_API_KEY` line with note about backward compat

### Step 8: Write tests for key rotation

**File:** `packages/server/src/lib/youtube.test.ts`

Add test cases:
- `getApiKey()` returns first key from multi-key list
- `markKeyExhausted()` causes `getApiKey()` to return next key
- When all keys exhausted, `getApiKey()` returns `""`
- `resetApiKeys()` restores all keys
- `withKeyRotation` retries with next key on quota error
- `withKeyRotation` throws when all keys exhausted
- Backward compat: single `YOUTUBE_API_KEY` still works

### Step 9: Update docs

**File:** `docs/youtube-api-setup.md`

- Add section on configuring multiple API keys
- Explain quota limits and rotation behavior

## Verification

```bash
pnpm test:server          # All server tests pass
pnpm -r typecheck         # Type-check passes
pnpm -r lint              # Lint passes
```

## Notes

- No database changes needed — all state is in-memory
- No UI changes — this is entirely server-side
- No shared package changes
- The `YOUTUBE_API_KEY` (singular) config export can stay for backward compat but `getApiKey()` will use the rotation pool
