# Task 37 — DevTool Flow-First Demo Mode

**Phase:** 5 — Polish & UX
**Depends on:** 33 (devtool-demo-mode), 35 (guided-demo-mode), 36 (guided-demo-additional-flows)
**Branch:** `feat/37-devtool-flow-first-demo`

---

## Goal

Restructure the DevTool page so that visiting `/devtool` auto-opens the flow picker modal. Selecting a flow automatically launches demo mode (seeds fresh DB, sets session flag) before starting the guided tour. Dismissing the modal without selecting exits demo mode and navigates home with production data. The "Launch Demo" button and manual demo entry are removed.

---

## UI: DevTool Page (`/devtool`)

**On mount:**
- Flow picker modal auto-opens via `openPicker()` in a `useEffect`
- Feature cards remain visible as informational backdrop behind the modal

**Removed elements:**
- "Launch Demo Mode" button and `handleLaunchDemo` logic
- "Exit Demo Mode" button and `handleExitDemo` logic
- "Start Guided Tour" button (modal opens automatically)
- Demo status info box (amber box showing current demo state)

**Kept elements:**
- Feature cards (13 Real Songs, 6 Demo Users, Full Interactivity, Achievements & Leaderboard)
- Page header with Flask icon and description

---

## UI: Flow Picker Modal (`GuidedDemoFlowPicker`)

**On flow selection:**
1. Show loading state (mode switch overlay)
2. Call `startDemo()` to seed fresh demo DB and flag session
3. Wait for refetch to complete
4. Navigate to `/` (home)
5. Start the selected guided flow via `startFlow(flowId)`

**On dismiss (close without selection):**
1. If currently in demo mode (`user.is_demo`), call `stopDemo()`
2. Clear TanStack Query cache
3. Navigate to `/` with production data

**Loading state:**
- Disable flow buttons during demo seed
- Show loading overlay via `ModeSwitchContext`

---

## DemoBanner

No changes. Keep both "Guided Tour" and "Exit Demo" buttons.

---

## Acceptance Criteria

- [ ] Visiting `/devtool` auto-opens the flow picker modal
- [ ] Selecting a flow auto-launches demo mode (seeds DB, sets session flag)
- [ ] After demo mode is active, navigates to `/` and starts the guided tour
- [ ] Dismissing the modal calls `stopDemo()` if in demo, clears cache, navigates to `/`
- [ ] "Launch Demo" and "Exit Demo" buttons are removed from DevTool page
- [ ] "Start Guided Tour" button is removed (modal auto-opens instead)
- [ ] Feature cards remain visible as backdrop content
- [ ] DemoBanner still shows both "Guided Tour" and "Exit Demo" buttons
- [ ] Loading state shown during demo seed process
- [ ] Error handling: if `startDemo()` fails, modal stays open with error feedback
- [ ] No TypeScript errors (`pnpm -r typecheck`)
- [ ] Passes lint (`pnpm -r lint`)
