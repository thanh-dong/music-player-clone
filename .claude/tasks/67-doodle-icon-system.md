# Task 67 — Complete Doodle Icon System

**Phase:** 6 — Polish & Delight
**Depends on:** 66 (doodle-gifs)
**Blocks:** —
**Branch:** `feat/67-doodle-icon-system`

---

## Goal
Replace all remaining lucide-react icons with custom SVG doodle components to achieve complete visual consistency with the Silentium brand. Create ~35 new doodle components covering navigation, playback controls, volume/audio, voting, actions, achievements, and UI controls—using a hybrid approach with simplified "icon-style" doodles for small functional elements (16-20px) and full "character-style" doodles for larger decorative elements (24px+).

---

## Doodle Component Inventory

### Navigation Doodles (Character-style, 24px)
| Component | Replaces | Description |
|-----------|----------|-------------|
| `DashboardDoodle` | `LayoutDashboard` | Mini stage/screen with face |
| `HistoryDoodle` | `History` | Clock/scroll character |
| `SettingsDoodle` | `Settings` | Gear with wrench character |
| `FlaskDoodle` | `FlaskConical` | Lab flask bubbling |
| `LogoutDoodle` | `LogOut` | Door with waving hand |

### Playback Control Doodles (Simplified, 16-20px)
| Component | Replaces | Description |
|-----------|----------|-------------|
| `PlayDoodle` | `Play` | Rounded triangle, subtle face |
| `PauseDoodle` | `Pause` | Two rounded bars, tiny dots as eyes |
| `SkipDoodle` | `SkipForward` | Triangle + line, motion lines |
| `StopDoodle` | `Square` | Rounded square |
| `DiscDoodle` | `Disc3` | Mini vinyl (simplified) |

### Volume/Audio Doodles (Simplified, 16-20px)
| Component | Replaces | Description |
|-----------|----------|-------------|
| `VolumeOffDoodle` | `VolumeX` | Speaker with X |
| `VolumeLowDoodle` | `Volume1` | Speaker + 1 wave |
| `VolumeHighDoodle` | `Volume2` | Speaker + 2 waves |
| `HeadphonesDoodle` | `Headphones` | Arc with ear cups |
| `MuteBellDoodle` | `BellOff` | Bell with slash |

### Voting Doodles (Mixed sizes)
| Component | Replaces | Description |
|-----------|----------|-------------|
| `ChevronUpDoodle` | `ChevronUp` | Hand-drawn arrow up |
| `ChevronDownDoodle` | `ChevronDown` | Hand-drawn arrow down |
| `SortDoodle` | `ArrowUpDown` | Two arrows crossing |

### Action Doodles (Mixed sizes)
| Component | Replaces | Description |
|-----------|----------|-------------|
| `PlusDoodle` | `Plus` | Plus with sparkles |
| `LinkDoodle` | `Link` | Chain link character |
| `CheckDoodle` | `Check` | Checkmark with bounce |
| `PencilDoodle` | `Pencil` | Pencil with face |
| `TrashDoodle` | `Trash2` | Bin with expression |
| `BanDoodle` | `Ban` | Circle with slash |
| `FlagDoodle` | `Flag` | Flag on pole waving |
| `MoreDoodle` | `EllipsisVertical` | Three dots dancing |
| `GripDoodle` | `GripVertical` | Dotted handle |

### Achievement Doodles (Character-style, 20-24px)
| Component | Replaces | Description |
|-----------|----------|-------------|
| `SunriseDoodle` | `Sunrise` | Sun peeking over hills |
| `FlameDoodle` | `Flame` | Fire character |
| `MusicDoodle` | `Music` | Note with headphones |
| `SparklesDoodle` | `Sparkles` | Star burst |
| `UndoDoodle` | `Undo2` | Curved arrow |

### UI Control Doodles (Simplified, 16px)
| Component | Replaces | Description |
|-----------|----------|-------------|
| `MenuDoodle` | `Menu` | Three lines wavy |
| `SlidersDoodle` | `SlidersHorizontal` | Two sliders |
| `ChevronLeftDoodle` | `ChevronDown` rotated | Hand-drawn chevron |
| `ExternalDoodle` | `ExternalLink` | Box with arrow |
| `CloseDoodle` | `X` | X with rounded ends |
| `RefreshDoodle` | `RefreshCw` | Circular arrow |
| `AlertDoodle` | `AlertCircle` | Circle with exclamation |
| `ShieldCheckDoodle` | `ShieldCheck` | Shield with check |

---

## File Structure

```
packages/web/src/components/doodles/
├── index.ts                    # Export all doodles
├── types.ts                    # Shared DoodleProps interface
├── animations/                 # Reusable animation wrappers
│   ├── DoodleWiggle.tsx
│   ├── DoodleBounce.tsx
│   └── DoodlePulse.tsx
├── icons/                      # Simplified icon-style doodles
│   ├── PlayDoodle.tsx
│   ├── PauseDoodle.tsx
│   ├── SkipDoodle.tsx
│   ├── StopDoodle.tsx
│   ├── DiscDoodle.tsx
│   ├── VolumeOffDoodle.tsx
│   ├── VolumeLowDoodle.tsx
│   ├── VolumeHighDoodle.tsx
│   ├── HeadphonesDoodle.tsx
│   ├── MuteBellDoodle.tsx
│   ├── ChevronUpDoodle.tsx
│   ├── ChevronDownDoodle.tsx
│   ├── ChevronLeftDoodle.tsx
│   ├── SortDoodle.tsx
│   ├── PlusDoodle.tsx
│   ├── LinkDoodle.tsx
│   ├── CheckDoodle.tsx
│   ├── PencilDoodle.tsx
│   ├── TrashDoodle.tsx
│   ├── BanDoodle.tsx
│   ├── FlagDoodle.tsx
│   ├── MoreDoodle.tsx
│   ├── GripDoodle.tsx
│   ├── MenuDoodle.tsx
│   ├── SlidersDoodle.tsx
│   ├── ExternalDoodle.tsx
│   ├── CloseDoodle.tsx
│   ├── RefreshDoodle.tsx
│   ├── AlertDoodle.tsx
│   └── ShieldCheckDoodle.tsx
└── characters/                 # Character-style doodles
    ├── DashboardDoodle.tsx
    ├── HistoryDoodle.tsx
    ├── SettingsDoodle.tsx
    ├── FlaskDoodle.tsx
    ├── LogoutDoodle.tsx
    ├── SunriseDoodle.tsx
    ├── FlameDoodle.tsx
    ├── MusicDoodle.tsx
    ├── SparklesDoodle.tsx
    └── UndoDoodle.tsx
```

---

## Component Specification

### DoodleProps Interface
```tsx
interface DoodleProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';  // 16px, 20px, 24px
  animate?: boolean;           // Enable/disable animation
}
```

### Technical Requirements
- All doodles use `currentColor` for theming via Tailwind classes
- SVG `viewBox` optimized for each size category
- `aria-hidden="true"` on all decorative doodles
- Support `prefers-reduced-motion` via CSS or prop
- Consistent stroke width (1.5-2.5px) and rounded caps

### Animation Classes (Tailwind)
- `animate-doodle-wiggle` - Subtle rotation for interactive elements
- `animate-doodle-bounce` - Bounce for success/positive actions
- `animate-doodle-pulse` - Pulse for attention/loading
- `animate-doodle-float` - Float for decorative elements

---

## Integration Points

### Files Requiring Import Updates (28 files)
1. `routes/login.tsx` - `AlertCircle`, `Slack`
2. `routes/_app.tsx` - `Menu`
3. `routes/_app/history.tsx` - `Check`, `ListPlus`, `Music`, `Plus`
4. `routes/_app/leaderboard.tsx` - `Flame`, `Music`, `Sparkles`, `Star`, `Sunrise`, `Trophy`, `Undo2`
5. `routes/_app/admin/users.tsx` - `ShieldCheck`
6. `routes/_app/admin/blacklist.tsx` - `Ban`, `X`
7. `routes/_app/devtool.tsx` - `Play`
8. `routes/_app/feature-requests.tsx` - `ChevronDown`, `ChevronUp`, `Pencil`, `Trash2`
9. `components/Sidebar.tsx` - `FlaskConical`, `History`, `LayoutDashboard`, `Lightbulb`, `LogOut`, `Settings`, `Trophy`, `X`
10. `components/PlaylistQueueRow.tsx` - `ChevronDown`, `ChevronUp`, `Disc3`, `GripVertical`
11. `components/NowPlayingBar.tsx` - `BellOff`, `ChevronDown`, `ChevronUp`, `EarOff`, `Headphones`, `Pause`, `Play`, `SkipForward`, `SlidersHorizontal`, `Square`, `VolumeX`
12. `components/AddSongSection.tsx` - `Link`, `Plus`
13. `components/AudioPlayer.tsx` - `Play`, `Volume2`, `VolumeX`
14. `components/AdminBroadcastControls.tsx` - `Pause`, `Play`, `SkipForward`, `Square`
15. `components/VolumeControl.tsx` - `Volume1`, `Volume2`, `VolumeX`
16. `components/admin/BlockSongModal.tsx` - `Ban`, `X`
17. `components/admin/FlaggedToolbar.tsx` - `CheckCircle`, `Trash2`
18. `components/admin/FlaggedSongRow.tsx` - `CheckCircle`, `ChevronDown`, `ChevronUp`, `ExternalLink`, `Flag`, `Trash2`
19. `components/DemoBanner.tsx` - `Play`, `X`
20. `components/SongActionMenu.tsx` - `Ban`, `EllipsisVertical`, `Flag`, `Trash2`
21. `components/ScheduleMuteButton.tsx` - `BellOff`
22. `components/FlagButton.tsx` - `Flag`
23. `components/BlockButton.tsx` - `Ban`
24. `components/LuckySkipButton.tsx` - `Zap`
25. `components/RouteErrorFallback.tsx` - `RefreshCw`
26. `components/MutationErrorBanner.tsx` - `X`
27. `components/PlaylistQueueSection.tsx` - `ArrowUpDown`, `ChevronDown`, `ThumbsUp`

---

## Acceptance Criteria

- [ ] All 35 new doodle components created in appropriate directories
- [ ] All doodles follow existing patterns (SVG, currentColor, aria-hidden, animations)
- [ ] All 28 files updated to use doodle components instead of lucide-react icons
- [ ] lucide-react dependency removed from package.json (if no longer needed)
- [ ] All doodles render correctly at their designated sizes (sm/md/lg)
- [ ] Animations respect `prefers-reduced-motion` setting
- [ ] No visual regressions in UI layout or spacing
- [ ] TypeScript types exported correctly from doodles/index.ts
