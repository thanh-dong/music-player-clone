# Task 20 — Lucky Skip UI

**Phase:** 4 — Polish
**Depends on:** 15 (lucky-skip-model), browser extension (deferred)
**Blocks:** —

---

## Goal

Build the UI for Lucky Skip once the browser extension is in place. Users can use their 1 weekly skip to bump the current song to the end of the queue.

---

## Pre-requisites

- Task 15 (Lucky Skip data model) must be complete
- Browser extension must be built (currently deferred)
- Extension reports "currently playing" to server in real-time

---

## UI

Skip button appears on:
- Dashboard → Now Playing section: "Skip" button below the song info
- Only shown if user has their weekly skip available

Button states:
- Available: "⚡ Lucky Skip (1 remaining this week)"
- Used: "Skip used this week" (disabled, greyed)

Confirmation dialog:
- "Use your Lucky Skip to move this song to the end of the queue?"
- "You won't get another skip until next Monday."
- Confirm / Cancel

---

## Server function: `useLuckySkip(song_id)`
- Calls `/internal/skips/use` (from task 15)
- Invalidates now-playing and playlist cache
- Returns updated skip status

---

## Acceptance Criteria

- [ ] Skip button visible on Dashboard when skip is available
- [ ] Confirmation dialog shown before using skip
- [ ] After skip: song moves to end of queue, button shows "used"
- [ ] Resets to available the following Monday
- [ ] Button hidden when extension is not connected (no "currently playing" data)
- [ ] `pnpm -r typecheck` passes
