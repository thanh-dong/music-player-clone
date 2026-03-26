# Lucky Skip UI — Implementation Report

**Plan:** `.claude/plan/23-lucky-skip-ui.md`
**Task spec:** `.claude/tasks/23-lucky-skip-ui.md`
**Date:** 2026-02-27

---

## Tasks Completed

### Task 1: `fetchSkipStatus` and `submitLuckySkip` server functions
**File:** `packages/web/src/lib/skips.ts` (created)

Created two server functions following the `flags.ts` / `voting.ts` pattern:
- `fetchSkipStatus` — no-input POST handler, returns `SkipStatus`, gracefully returns `{ used: false, iso_week: "" }` when unauthenticated
- `submitLuckySkip` — POST handler with Zod-validated `song_id`, throws when unauthenticated

**Deviation from plan:** `useLuckySkip` was renamed to `submitLuckySkip` during code quality review to avoid conflicting with React's `use` prefix hook naming convention. The schema was also renamed from `useSkipInputSchema` to `skipUseInputSchema` to match the `flagSongInputSchema` naming pattern used in `flags.ts`.

### Task 2: `SkipModal` confirmation dialog
**File:** `packages/web/src/components/SkipModal.tsx` (created)

Followed the `FlagModal.tsx` pattern — fixed overlay with centered dialog. Uses design tokens (`bg-surface-elevated`, `text-text-primary`, `text-text-secondary`, `text-text-muted`, `bg-orange-accent`) throughout, which is strictly better than `FlagModal`'s hardcoded hex values.

**Post-review fix:** `hover:bg-border` on the Cancel button was replaced with `hover:bg-[#444444]` — `border` is a border/divider token, not a surface color, and using it as a background hover was semantically incorrect.

### Task 3: `LuckySkipButton` component
**File:** `packages/web/src/components/LuckySkipButton.tsx` (created)

Button with three states:
- **Available:** `⚡ Lucky Skip (1 remaining this week)` — orange text, enabled
- **Pending:** same button, `disabled` + `opacity-50`
- **Used:** `Skip used this week` — muted text, `cursor-not-allowed`, early return guard

Modal trigger via local `useState(false)`, mirroring `FlagButton.tsx`.

### Task 4: Dashboard integration
**File:** `packages/web/src/routes/_app/index.tsx` (modified)

- Added `fetchSkipStatus()` to the route loader's `Promise.all`
- Added `useSuspenseQuery` for `["skip-status"]` with same poll interval as other queries
- Added `useMutation` (`skipMutation`) invalidating `["now-playing"]`, `["playlist-today"]`, `["skip-status"]`, `["dashboard-stats"]` on success
- Extended `NowPlayingPanelProps` with `skipUsed`, `onSkip`, `isSkipPending`
- Rendered `LuckySkipButton` inside the song-truthy branch of `NowPlayingPanel` (hidden when no song is playing)

### Task 5: Final verification
- `pnpm -r typecheck` — clean across all three packages
- `pnpm lint` — clean (88 files, no fixes applied)

---

## Design Fidelity Notes

**Design file:** `designs/screen-1-dashboard.pen`

The dashboard design does not show a Lucky Skip button in the Now Playing panel — the feature is a new addition layered on top of the existing `npControls` row. Styling decisions were made to be consistent with the existing design system tokens:

- Button background: `bg-surface-elevated` (`#282828`) — matches the elevated surface used for chips and vote buttons in the design
- Available state text: `text-orange-accent` (`#FF6B35`) — the secondary accent used for quota indicators in the stat cards
- Used state text: `text-text-muted` (`#6A6A6A`) — consistent with other disabled/placeholder text in the panel
- Modal backdrop: `rgba(0,0,0,0.7)` — matches `FlagModal`
- Modal container: `bg-surface-elevated` with `rounded-xl` — consistent with other dialog surfaces

---

## Files Created / Modified

| File | Status |
|---|---|
| `packages/web/src/lib/skips.ts` | Created |
| `packages/web/src/components/SkipModal.tsx` | Created |
| `packages/web/src/components/LuckySkipButton.tsx` | Created |
| `packages/web/src/routes/_app/index.tsx` | Modified |

---

## Commits

| SHA | Message |
|---|---|
| `1959793` | feat(lucky-skip): add fetchSkipStatus and useLuckySkip server functions |
| `77680cc` | refactor(lucky-skip): rename useLuckySkip to submitLuckySkip, fix schema naming |
| `663a4fc` | feat(lucky-skip): add SkipModal confirmation dialog component |
| `029c335` | feat(lucky-skip): add LuckySkipButton component |
| `1c8b574` | feat(lucky-skip): wire LuckySkipButton into NowPlayingPanel on dashboard |
| `c6c3dfc` | fix(lucky-skip): use proper hover color on SkipModal cancel button |

---

## Acceptance Criteria

| Criterion | Status |
|---|---|
| Skip button visible on Dashboard when skip available | ✅ |
| Confirmation dialog shown before using skip | ✅ |
| After skip: song moves to end of queue, button shows "used" | ✅ (queue ordering handled by existing server logic; queries invalidated on success) |
| Resets to available the following Monday | ✅ (handled by existing server ISO-week logic) |
| Button hidden when extension not connected / no song playing | ✅ (button inside `if (!song)` guard in `NowPlayingPanel`) |
| `pnpm -r typecheck` passes | ✅ |

---

## Known Issues / Follow-up

- **`SkipStatus.skip_song_id` is unused:** The `SkipStatus` type includes `skip_song_id?: number` (the ID of the song that was skipped this week). The current UI discards this — the "Skip used this week" state doesn't indicate which song was skipped. This is intentional for this implementation but the field is available if a future enhancement wants to display it.
- ~~**Button label hardcodes "1 remaining this week"**~~ — **Fixed** (`.claude/reports/23-lucky-skip-ui-fix-report.md`): `LuckySkipButton` now imports and uses `WEEKLY_SKIP_LIMIT` from `@music-player/shared`.
- ~~**`SkipModal` Cancel button uses `hover:bg-[#444444]`**~~ — **Fixed** (`.claude/reports/23-lucky-skip-ui-fix-report.md`): Cancel button now uses `bg-surface-elevated` at rest and `hover:bg-surface-hover`, matching design tokens.
- **`FlagModal` uses raw hex colors:** `SkipModal` uses design tokens throughout, which is better. `FlagModal` still uses hardcoded hex values (`#282828`, `#B3B3B3`, etc.) — a separate cleanup task.
