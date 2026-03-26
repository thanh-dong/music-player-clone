# Fix Plan: Replace Login Background with Coffee Bean Doodle

## Bug Description
Replace the static login-bg.png background image in the login page left panel with a funny animated doodle - a hand-drawn style coffee bean character holding a coffee cup, similar to the reference image provided.

## Root Cause
The login page left panel currently uses a static PNG background (`login-bg.png`) which lacks the playful animated personality that the doodle system provides elsewhere in the app. The image shows a charming hand-drawn coffee bean character with arms, legs, holding a steaming coffee cup - perfect for the "coffee break while listening to music" vibe.

## Design Reference
- Reference image: Hand-drawn coffee bean character with:
  - Coffee bean shaped body (oval with center line)
  - Simple stick arms and legs
  - Holding a coffee cup in one hand
  - Steam rising from the cup
  - Simple facial features (closed eyes, content expression)
  - Sketchy, hand-drawn line style

## Fix Tasks

### Task 1: Create CoffeeBeanDoodle Component
**File:** `packages/web/src/components/doodles/CoffeeBeanDoodle.tsx`

Create an SVG-based animated doodle component that depicts a coffee bean character:
- Coffee bean body with characteristic center line
- Simple stick limbs (arms and legs)
- Coffee cup in one hand with steam animation
- Content facial expression (simple closed eyes)
- Hand-drawn sketch style with slightly irregular lines
- CSS animation for subtle floating/breathing motion
- Steam particles with gentle rise animation

### Task 2: Update Doodles Index Export
**File:** `packages/web/src/components/doodles/index.ts`

Add export for the new CoffeeBeanDoodle component.

### Task 3: Update Login Page Left Panel
**File:** `packages/web/src/routes/login.tsx`

Replace the background image style with:
- Remove `backgroundImage: "url('/images/login-bg.png')"` and related background styles
- Add a warm terracotta-tinted background color or gradient
- Center the CoffeeBeanDoodle component in the left panel
- Keep the floating music notes as additional decoration
- Maintain the gradient overlay and brand content at the bottom

### Task 4: Add CSS Animations
**File:** `packages/web/src/styles/app.css`

Add CSS animations for:
- Steam rising animation (gentle float upward with fade)
- Subtle breathing/floating for the coffee bean character
- Reduced motion support

## Verification Steps
1. TypeScript type checking passes
2. Login page displays the animated coffee bean doodle instead of static image
3. Doodle is centered and properly sized in the left panel
4. Animation respects reduced motion preferences
5. Floating music notes still appear as decoration
6. Brand content (silentium.fm logo and tagline) remains at bottom
