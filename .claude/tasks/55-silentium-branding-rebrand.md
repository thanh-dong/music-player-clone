# Task 55 — Silentium Branding Rebrand

**Phase:** 5 — Polish & Hardening
**Depends on:** —
**Blocks:** —
**Branch:** `feat/55-silentium-branding-rebrand`

---

## Goal

Apply Silentium Vietnam branding throughout the Music Player project, transforming the UI from a dark Spotify-inspired theme to a warm, minimalist aesthetic inspired by the Okulara design pattern. This creates a cohesive, professional look that reinforces team identity.

---

## Design System

### Color Palette (Okulara-inspired)

| Token | Hex | Usage |
|-------|-----|-------|
| `--page-bg` | `#f7f5f0` | Main background (light warm cream) |
| `--surface` | `#fcf9f2` | Cards, song items, elevated surfaces |
| `--surface-elevated` | `#ffffff` | Higher elevation (sidebar active states) |
| `--surface-hover` | `#f5f0e8` | Hover states |
| `--accent-primary` | `#da4b2c` | Primary buttons, active states, logo dots, terracotta |
| `--accent-primary-hover` | `#c73a1f` | Primary hover state |
| `--accent-secondary` | `#d48572` | Soft accents, secondary orange |
| `--accent-soft` | `#f5e5e1` | Very soft peach for backgrounds, borders |
| `--text-primary` | `#1d1d1f` | Headlines, primary text (near-black) |
| `--text-secondary` | `#6b6b6b` | Body text, labels |
| `--text-muted` | `#9e908a` | Disabled, placeholders (warm gray) |
| `--text-inverse` | `#ffffff` | Text on dark/accent backgrounds |
| `--border` | `#e8e4dc` | Subtle borders, dividers |
| `--overlay` | `rgba(29,29,31,0.4)` | Modal overlays |

### Typography

- **Display/Headlines:** DM Serif Display - elegant, editorial style for "Good afternoon!", "Up Next"
- **Logo:** DM Serif Display with decorative dots
- **Body/UI:** DM Sans (400, 500, 600, 700) - clean, geometric, matches "silentium." logo
- **Monospace:** JetBrains Mono (timers, stats)

### UI Tokens

- **Card border-radius:** 20-24px (generous, organic)
- **Song item border-radius:** 16px
- **Card shadow:** `0 4px 20px rgba(218,75,44,0.08)` (terracotta-tinted)
- **Song item shadow:** `0 2px 8px rgba(29,29,31,0.05)` (subtle lift)
- **Song item accent:** 3px terracotta bar on right side
- **Button border-radius:** 12px

---

## UI: Screen 1 — Dashboard (`/`)

### Layout Changes
- Background: light warm cream (`#f7f5f0`)
- Sidebar: warm cream with subtle right border
- Cards: warm cream surface (`#fcf9f2`) with terracotta-tinted shadows
- Stats cards: terracotta accent color for values
- Song items: warm cream with subtle shadow + terracotta right accent bar

### Components to Update
1. **Sidebar** — warm cream background, "silentium." wordmark with decorative dots, active state with soft peach background
2. **Header** — "Good afternoon!" in DM Serif Display, terracotta color
3. **Stats Row** — warm cream cards with terracotta numbers, generous 20px radius
4. **Now Playing** — warm cream card, album art with 16px radius, terracotta NOW PLAYING badge
5. **Up Next Queue** — warm cream card, song items with subtle shadow + terracotta accent bar
6. **Vote Buttons** — terracotta accent

### Logo Treatment
- "silentium." wordmark in DM Serif Display
- Two decorative dots (terracotta + soft peach)
- Clean, minimal aesthetic

---

## UI: All Other Screens

Apply the same color system consistently:
- **Login page** — light warm cream background, terracotta primary button
- **Playlist/Queue** — warm cream cards on lighter cream background
- **Leaderboard** — warm cream card, terracotta accents for top ranks
- **Admin pages** — same light theme, maintain hierarchy
- **Demo mode** — update tour highlights to terracotta

---

## Technical Implementation

### Files to Modify

1. **packages/web/src/styles/app.css**
   - Update all CSS custom properties to new Okulara color palette
   - Add DM Sans + DM Serif Display font imports
   - Update theme block with new tokens
   - Add song item shadow and accent bar styles

2. **packages/web/src/components/Sidebar.tsx**
   - Update logo from radio icon to "silentium." wordmark with decorative dots
   - Change background to warm cream
   - Update active nav item styling with soft peach
   - Use DM Serif Display for logo

3. **packages/web/src/routes/login.tsx**
   - Replace dark login background with light warm cream
   - Update button colors to terracotta
   - Update logo to wordmark style

4. **packages/web/src/components/PageWrapper.tsx**
   - Update header to use DM Serif Display
   - Update header text colors to terracotta
   - Update stats card styling with generous radius and terracotta shadows

5. **packages/web/src/components/NowPlayingBar.tsx**
   - Update to light theme (warm cream background)
   - Terracotta accent for controls

6. **packages/web/src/components/PlaylistQueueSection.tsx** (or song list component)
   - Update song items to warm cream with subtle shadow
   - Add terracotta right accent bar (3px)
   - 16px border radius

7. **packages/web/public/favicon.svg**
   - Update to new brand colors (terracotta #da4b2c)

---

## Acceptance Criteria

- [ ] All CSS custom properties updated to Okulara warm minimalism palette
- [ ] DM Sans and DM Serif Display fonts loaded and applied
- [ ] Sidebar shows "silentium." wordmark with decorative dots
- [ ] Dashboard displays on light warm cream background (#f7f5f0)
- [ ] Cards use warm cream surface (#fcf9f2) with terracotta-tinted shadows
- [ ] Song items have subtle shadow + 3px terracotta right accent bar
- [ ] All buttons use terracotta (#da4b2c) as primary color
- [ ] Login page updated to light theme
- [ ] Favicon updated to terracotta color
- [ ] All screens (queue, leaderboard, admin) use consistent light theme
- [ ] No visual regressions in component functionality
- [ ] Design file `screen-1-dashboard.pen` updated to reflect new branding
