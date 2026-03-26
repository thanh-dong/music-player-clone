# Task 24 — YouTube Data API Integration + Embeddability Check

**Phase:** 4 — Polish
**Depends on:** 04 (add-song), 08 (blacklist)
**Blocks:** —

---

## Goal

Upgrade from YouTube oEmbed (title + thumbnail only) to the full YouTube Data API v3. This unlocks:
1. **Embeddability verification** — block videos that can't play outside YouTube (error 150/101) at preview time, before users add them
2. Genre/category detection for automatic genre blacklist enforcement
3. Duration display in the playlist queue

---

## What We Gain

| Field | oEmbed | YouTube Data API |
|---|---|---|
| Title | ✅ | ✅ |
| Thumbnail | ✅ | ✅ |
| Embeddable check | ❌ | ✅ (`status.embeddable`) |
| Duration | ❌ | ✅ (ISO 8601 format) |
| Category / Genre | ❌ | ✅ (categoryId → category name) |
| Channel name | ✅ (author_name) | ✅ |
| View count | ❌ | ✅ |

---

## Environment Variable

```
YOUTUBE_API_KEY=AIza...
```

---

## YouTube Categories

YouTube Data API returns `categoryId` (integer). Map to human-readable names:

```typescript
const YT_CATEGORIES: Record<string, string> = {
  '10': 'Music',
  '24': 'Entertainment',
  // ... full list
}
```

For genre detection within Music category, use video tags (keywords) from the API response — look for genre keywords like "rock", "pop", "hip-hop", etc.

---

## Implementation

### Update `fetchVideoMetadata()` in `packages/server/src/lib/youtube.ts`

```typescript
export async function fetchVideoMetadata(youtubeId: string) {
  if (process.env.YOUTUBE_API_KEY) {
    // Use Data API: get snippet + contentDetails + status in one call
    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?id=${youtubeId}&part=snippet,contentDetails,status&key=${process.env.YOUTUBE_API_KEY}`
    )
    // Parse and return enriched metadata including embeddable, duration, genre
  } else {
    // Fall back to oEmbed (no embeddability check available)
  }
}
```

### Embeddability Check (Preview Route)

In `/songs/preview`:
1. Call `fetchVideoMetadata()` which now returns an `embeddable` field
2. If `embeddable === false`, return error: `{ success: false, error: "This video cannot be played outside YouTube. Please try a different video." }`
3. Preview card shows the error message, Add button stays disabled

**Edge cases:**
- **Missing API key:** Skip embeddability check, fall through to oEmbed-only behavior. Log a warning.
- **Data API failure (rate limit, network):** Treat as non-blocking — still return the preview. Don't let a Google outage break the add flow.
- **Video is private/deleted:** oEmbed already catches this (404). Embeddable check only runs if metadata fetch succeeds.

### Duration Display

With duration available, update:
- Playlist Queue: show actual `m:ss` instead of `-:--`
- Dashboard: show time-until-end for now playing

### Genre Auto-Detection on Song Add

When a song is added:
1. Fetch metadata including genre tags
2. Check against `blocked_genres` table (case-insensitive)
3. If match: reject submission with "This genre is blocked"
4. If no match: store genre on `songs.genre` for future blocking

---

## UI: Add Song Page (`/add`)

When the preview server function returns the "cannot be played outside YouTube" error:
- Display the error message in the preview card area
- Add button remains disabled (existing behavior when no valid preview)
- No new UI components needed — surfaces existing error handling

---

## Migration

When API key becomes available:
- Backfill `songs.genre` for today's songs (one-time script)
- No schema changes needed

---

## Acceptance Criteria

- [ ] When `YOUTUBE_API_KEY` is set, Data API is used instead of oEmbed for metadata
- [ ] Videos with `embeddable: false` are blocked at preview time with clear error message
- [ ] Add button stays disabled for non-embeddable videos
- [ ] Duration shown in playlist queue (m:ss format)
- [ ] Genre auto-detected and stored on song add
- [ ] Genre blacklist enforced automatically on song add
- [ ] Falls back to oEmbed if API key not configured (no embeddability check)
- [ ] Data API failure is non-blocking — preview still works
- [ ] `pnpm -r typecheck` passes
