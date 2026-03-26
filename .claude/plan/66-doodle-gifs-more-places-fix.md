# Fix Plan: Add Doodles to More Places

## Goal
Add playful doodle characters to more locations throughout the SilentiumFM web app to make it even more fun and delightful.

## Current Doodle Implementation
Doodles are already integrated in:
- Login page (full party scene)
- PlaylistQueueSection empty states
- AddSongSection success state
- Sidebar decorative element
- NowPlayingBar idle state
- Loading states (AppLayoutPending, PagePending, SkeletonWithDoodle)
- RouteErrorFallback (sad headphone Lottie)

## New Doodle Locations

### 1. PageWrapper Header (SharedHeader)
**File:** `packages/web/src/components/PageWrapper.tsx`
**Location:** Next to the greeting or weather widget
**Doodle:** Small MusicNoteDoodle or StarDoodle as decorative accent
**Details:** Add a tiny floating music note near the greeting or stats

### 2. Leaderboard Page - Empty State
**File:** `packages/web/src/routes/_app/leaderboard.tsx`
**Location:** When rankings.length === 0 (line 131)
**Doodle:** TrophyDoodle (new) or StarDoodle
**Details:** Replace the plain "No rankings yet" text with a fun empty state

### 3. Leaderboard Page - Achievement Panel Header
**File:** `packages/web/src/routes/_app/leaderboard.tsx`
**Location:** AchievementPanel component, near the "Achievements" title
**Doodle:** Small StarDoodle or SparkleDoodle (new) as decorative accent

### 4. History Page - Empty Panel
**File:** `packages/web/src/routes/_app/history.tsx`
**Location:** EmptyPanel component (line 316-321)
**Doodle:** SearchDoodle or ClockDoodle (new)
**Details:** "Select a date to view the archive" - add a searching/history themed doodle

### 5. History Page - Empty Date List
**File:** `packages/web/src/routes/_app/history.tsx`
**Location:** DateList when dates.length === 0 (line 62-68)
**Doodle:** EmptyBoxDoodle or CalendarDoodle (new)

### 6. History Page - No Songs Archived
**File:** `packages/web/src/routes/_app/history.tsx`
**Location:** SnapshotPanel when snapshot.songs.length === 0 (line 208-209)
**Doodle:** EmptyBoxDoodle or MusicNoteDoodle

### 7. Feature Requests - Empty State
**File:** `packages/web/src/routes/_app/feature-requests.tsx`
**Location:** When filtered.length === 0 (line 124-129)
**Doodle:** LightbulbDoodle (new) for ideas/features, or ThumbsUpDoodle
**Details:** "No feature requests yet. Be the first!" - add a creative/idea themed doodle

### 8. Admin Flagged Page - Empty States
**File:** `packages/web/src/routes/_app/admin/flagged.tsx`
**Location:**
- Suspended section empty (line 178-179)
- Under Watch section empty (line 210-211)
**Doodle:** ShieldDoodle (new) or CheckDoodle (new) - "all clear" themed

### 9. Admin Blacklist Page - Empty State
**File:** `packages/web/src/routes/_app/admin/blacklist.tsx`
**Location:** When blacklistedSongs.length === 0 (line 141-142)
**Doodle:** ShieldCheckDoodle (new) or ThumbsUpDoodle - "all clear" theme

### 10. Admin Users Page - Empty State
**File:** `packages/web/src/routes/_app/admin/users.tsx`
**Location:** When filtered.length === 0 (line 148-151)
**Doodle:** PeopleDoodle (new) or SearchDoodle

### 11. Skip Modal
**File:** `packages/web/src/components/SkipModal.tsx`
**Location:** Modal content, decorative element
**Doodle:** LuckyDoodle (new) - four-leaf clover or lucky-themed character

### 12. Replay Confirm Modal
**File:** `packages/web/src/components/ReplayConfirmModal.tsx`
**Location:** Modal content
**Doodle:** VinylDoodle or MusicNoteDoodle

### 13. Flag Modal
**File:** `packages/web/src/components/FlagModal.tsx`
**Location:** Modal content
**Doodle:** WarningDoodle (new) or FlagDoodle (new)

### 14. Unflag Modal
**File:** `packages/web/src/components/UnflagModal.tsx`
**Location:** Modal content
**Doodle:** ThumbsUpDoodle or HeartDoodle

### 15. Block Song Modal
**File:** `packages/web/src/components/admin/BlockSongModal.tsx`
**Location:** Modal content
**Doodle:** ShieldDoodle or StopDoodle (new)

### 16. Demo Banner
**File:** `packages/web/src/components/DemoBanner.tsx`
**Location:** Banner decoration
**Doodle:** Small PartyLightsDoodle or StarDoodle

### 17. Offline Indicator
**File:** `packages/web/src/routes/_app.tsx`
**Location:** Offline banner (line 137-143)
**Doodle:** SleepyHeadphonesDoodle (small) or DisconnectDoodle (new)

### 18. Now Playing Bar - Playing State
**File:** `packages/web/src/components/NowPlayingBar.tsx`
**Location:** When music is actively playing
**Doodle:** Small animated equalizer or music notes floating

## New Doodle Components to Create

1. **TrophyDoodle** - For leaderboard/achievements
2. **ShieldDoodle** - For admin/security contexts
3. **CheckDoodle** - For success/confirmation states
4. **LightbulbDoodle** - For ideas/feature requests
5. **CalendarDoodle** - For history page
6. **PeopleDoodle** - For user management
7. **WarningDoodle** - For flagging/warning states
8. **ClockDoodle** - For history/time-related contexts

## Implementation Strategy

For each location:
1. Import the appropriate doodle component
2. Place it in a decorative but non-intrusive position
3. Use appropriate sizing (usually 48px-96px for empty states, 16px-32px for accents)
4. Apply opacity (60-80%) for subtlety
5. Respect `prefers-reduced-motion` (already handled in CSS)

## Verification

After implementation:
- Run `pnpm -r typecheck` to ensure no type errors
- Run `pnpm -r lint` to ensure code style compliance
- Visually verify each new doodle location
