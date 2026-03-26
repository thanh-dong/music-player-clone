# Fix Plan: Add Doodles to More Places (Phase 2)

## Bug Description
The user wants to decorate the web app by adding doodle gifs into more areas where there is whitespace or wherever we can add them. This is an extension of the previous doodle implementation to make the app even more delightful and playful.

## Root Cause Analysis
The previous implementation added doodles to many key areas, but there are still whitespace opportunities throughout the app that could benefit from decorative doodles:
1. Stats row icons in PageWrapper use static Lucide icons
2. Daily limit message in AddSongSection could use a doodle
3. Listener dropdown empty state is plain text
4. FallbackBanner uses a static info icon
5. Admin pages have minimal decoration
6. Extension page has a plain empty state
7. GuidedDemoFlowPicker uses Lucide icons instead of doodles
8. Devtool page uses Lucide icons for feature cards

## Design Reference
- **Design file**: N/A (following existing doodle patterns)
- **Color palette**: Terracotta (`accent-primary`, `accent-secondary`)
- **Opacity**: 50-70% for subtlety
- **Sizing**: 16px-24px for decorative accents, 48px-96px for empty states
- **Animation**: Respect `prefers-reduced-motion` (handled in CSS)

## Fix Tasks

### Task 1: PageWrapper Stats Row - Add Doodle Icons
**Files**: `packages/web/src/components/PageWrapper.tsx`
**Changes**:
- Replace `Disc` icon with `VinylDoodle` for songs added stat
- Replace `Heart` icon with `HeartDoodle` for queue count stat
- Replace `Headphones` icon with `SpeakerDoodle` or `SleepyHeadphonesDoodle` for listeners stat
- Size: 14px-16px (small decorative accents)
- Keep weather icon as-is (emoji-based)

### Task 2: AddSongSection - Daily Limit Doodle
**Files**: `packages/web/src/components/AddSongSection.tsx`
**Changes**:
- Add `CoffeeBeanDoodle` to the daily limit reached message (line 358-361)
- Position: Left of the text or as a decorative element
- Size: 24px-32px
- Theme: "Come back tomorrow" = coffee break theme

### Task 3: PageWrapper - Listener Dropdown Empty State
**Files**: `packages/web/src/components/PageWrapper.tsx`
**Changes**:
- Add `SleepyHeadphonesDoodle` to the "No one is jamming right now" empty state (line 129-131)
- Size: 48px-64px
- Position: Centered above the text

### Task 4: FallbackBanner - Decorative Doodle
**Files**: `packages/web/src/components/FallbackBanner.tsx`
**Changes**:
- Replace `Info` icon with `CalendarDoodle` (playing yesterday's favorites theme)
- Size: 14px-16px
- Keep the same styling and layout

### Task 5: Admin Extension Page - Empty State Doodle
**Files**: `packages/web/src/routes/_app/admin/extension.tsx`
**Changes**:
- Add `LightbulbDoodle` to the "Extension setup coming soon" message
- Size: 64px-80px
- Position: Above the text, centered
- Add encouraging subtext with the doodle

### Task 6: GuidedDemoFlowPicker - Doodle Icons
**Files**: `packages/web/src/components/GuidedDemoFlowPicker.tsx`
**Changes**:
- Replace FLOW_ICONS Lucide icons with doodle components:
  - `music` → `MusicNoteDoodle`
  - `thumbs-up` → `ThumbsUpDoodle`
  - `trophy` → `TrophyDoodle`
  - `flag` → `WarningDoodle`
  - `shield-alert` → `ShieldDoodle`
  - `ban` → `EmptyBoxDoodle` (or create new if needed)
- Size: 20px-24px
- Keep circular background

### Task 7: Devtool Page - Feature Card Doodles
**Files**: `packages/web/src/routes/_app/devtool.tsx`
**Changes**:
- Replace Lucide icons with doodles in FeatureCard:
  - `Music` → `MusicNoteDoodle`
  - `Users` → `PeopleDoodle`
  - `ThumbsUp` → `ThumbsUpDoodle`
  - `Trophy` → `TrophyDoodle`
- Size: 20px
- Keep circular background and styling

### Task 8: Devtool Launch Panel - Decorative Doodle
**Files**: `packages/web/src/routes/_app/devtool.tsx`
**Changes**:
- Replace `Play` icon in launch panel with `StarDoodle` or `PartyLightsDoodle`
- Size: 28px
- Position: Inside the circular background

### Task 9: AddSongSection - Search Loading State
**Files**: `packages/web/src/components/AddSongSection.tsx`
**Changes**:
- Add `LoadingDotsDoodle` or `EqualizerDoodle` to search loading state (line 268-271)
- Replace the `Loader2` spinner with a doodle
- Size: 16px-20px

### Task 10: NowPlayingBar - Mobile Mini Bar Empty State
**Files**: `packages/web/src/components/NowPlayingBar.tsx`
**Changes**:
- Replace `Disc3` icon in mobile mini-bar empty state (line 646) with `EqualizerDoodle`
- Size: 16px
- Keep same styling

## Verification Steps
1. Run `pnpm -r typecheck` to ensure no type errors
2. Run `pnpm -r lint` to ensure code standards
3. Visually verify each location:
   - Stats row shows animated doodle icons
   - Daily limit message has coffee bean doodle
   - Listener dropdown empty state shows sleepy headphones
   - Fallback banner shows calendar doodle
   - Extension page shows lightbulb doodle
   - Guided demo picker shows doodle icons
   - Devtool page shows doodle icons
   - Search loading shows animated doodle
   - Mobile mini-bar shows equalizer doodle

## Notes
- All doodles should use existing components from `components/doodles/index.ts`
- Follow the same patterns established in previous doodle implementations
- Maintain accessibility with `aria-hidden="true"` on decorative doodles
- Use appropriate animation classes (animate-bounce-gentle, animate-sway, etc.)
