# 72 — YouTube API Key Rotation

## Summary

Add support for multiple YouTube API keys with automatic rotation when quota is exceeded. Currently a single `YOUTUBE_API_KEY` is used across search, metadata, and playlist import — when its daily quota (10,000 units) is exhausted, all YouTube features break until midnight Pacific.

## Problem

- YouTube Data API v3 has a daily quota of 10,000 units per key
- Search costs 100 units per call, video lookups cost 1-3 units
- A single key can only support ~100 searches/day
- When quota is hit, search, metadata, and playlist import all fail

## Solution

Reactive key rotation: try the current key, if `quotaExceeded` is returned, mark it as exhausted, rotate to the next key, and retry. When all keys are exhausted, throw the existing quota error.

## Design Decisions

- **Env var format**: `YOUTUBE_API_KEYS` (comma-separated list). Falls back to existing `YOUTUBE_API_KEY` (singular) for backward compatibility.
- **Rotation strategy**: Reactive — rotate on `quotaExceeded` error, not proactive tracking.
- **Exhausted key handling**: Move to back of the list (no cooldown timer). All-exhausted = throw quota error.
- **Scope**: All 3 consumers share the same rotation pool (search, metadata, playlist import) via the existing `getApiKey()` function.
- **State**: In-memory only. Server restart resets all keys to active. This is fine since quota resets daily at midnight PT and servers restart frequently.

## Key Files

| File | Change |
|------|--------|
| `packages/server/src/lib/config.ts` | Parse `YOUTUBE_API_KEYS` env var into array |
| `packages/server/src/lib/youtube.ts` | Replace `getApiKey()` with rotation-aware key manager; add `markKeyExhausted()` and `getNextKey()` |
| `packages/server/src/lib/youtube-search.ts` | Call `markKeyExhausted()` on quota error, retry with next key |
| `packages/server/src/lib/youtube-metadata.ts` | Call `markKeyExhausted()` on quota error, retry with next key |
| `packages/server/src/lib/youtube.ts` (playlist) | Call `markKeyExhausted()` on quota error, retry with next key |
| `.env.example` | Add `YOUTUBE_API_KEYS` example |
| `docs/youtube-api-setup.md` | Document multi-key setup |

## API Design

```typescript
// In youtube.ts or a new youtube-keys.ts

/** Returns the current active API key, or empty string if all exhausted */
export function getApiKey(): string

/** Marks the given key as exhausted, rotates to next */
export function markKeyExhausted(key: string): void

/** Returns true if there are still usable keys */
export function hasAvailableKeys(): boolean

/** Resets all keys to active (called on server start, or could be exposed as admin endpoint) */
export function resetApiKeys(): void
```

## Retry Logic

Each consumer wraps its fetch in a retry loop:
1. Get key via `getApiKey()`
2. Make API call
3. If `quotaExceeded` → `markKeyExhausted(key)`, go to step 1
4. If no keys left → throw quota error
5. Max retries = number of configured keys (prevent infinite loops)

## Success Criteria

- [ ] Multiple API keys can be configured via `YOUTUBE_API_KEYS` env var
- [ ] Single `YOUTUBE_API_KEY` still works (backward compat)
- [ ] When one key's quota is exceeded, the next key is automatically used
- [ ] When all keys are exhausted, the existing quota error message is shown
- [ ] All 3 consumers (search, metadata, playlist) use the rotation
- [ ] Server tests pass
- [ ] Type-check passes
