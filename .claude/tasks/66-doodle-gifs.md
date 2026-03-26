# Task 66: Add Doodle GIFs for Fun UI

## Overview
Add playful hand-drawn doodle animations throughout the app to make the UI more fun and engaging. Uses Lottie JSON for complex character animations and CSS/SVG for simple UI accents.

## Motivation
The app has a warm, minimal aesthetic with terracotta accents. Adding doodle animations (like the coffee bean sipping example) will:
- Make empty states feel less empty
- Add personality to loading/error states
- Create delightful micro-moments throughout the UI
- Reinforce the cozy, office-friendly vibe

## Scope

### Doodle Locations
| Location | Animation | Type |
|----------|-----------|------|
| Empty queue | Coffee bean sipping + "Waiting for tunes" | Lottie |
| Loading states | Bouncing music notes | CSS/SVG |
| Error fallback | Sad headphone character | Lottie |
| Add song success | Confetti burst + happy note | Lottie |
| Now playing bar | Subtle equalizer bars | CSS (existing) |
| Login page | Floating music notes | CSS/SVG |

### Technical Approach
- **Lottie** for complex character animations (vector-based, tiny file size)
- **CSS/SVG** for simple UI accents (zero deps, full color control)
- Unified `<Doodle />` component API that handles both types

## Dependencies
- `lottie-react` for Lottie animation support

## Acceptance Criteria
- [ ] Doodle component created with support for Lottie and CSS animations
- [ ] Empty queue state shows coffee bean sipping animation
- [ ] Loading states show bouncing music notes
- [ ] Error fallback shows sad headphone character
- [ ] Add song success shows confetti burst
- [ ] Login page has floating music notes background
- [ ] All animations respect `prefers-reduced-motion`
- [ ] Doodles match terracotta color theme

## Related
- Current aesthetic: Okulara Warm Minimalism with terracotta palette
- Existing animations: Mini equalizer bars in app.css
