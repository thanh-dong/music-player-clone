# Task 41 — Shared Page Wrapper + Weather Badge

**Phase:** 6 — UI Polish
**Depends on:** —
**Blocks:** —
**Branch:** `fix/fe-reduce-call-and-improve-buffering`

---

## Goal

Extract the dashboard header (greeting + badges row) into a reusable `PageWrapper` component shared across all pages. Add a weather badge (wttr.in, Ho Chi Minh City / Sala) to the badges row. UI-only changes — no backend, no frontend logic changes.

---

## UI: Shared Header (all pages)

```
┌─────────────────────────────────────────────────────────┐
│  Good morning, Linh!                                    │
│                                                         │
│  [☀️ 32°C]  [Reset 5h 23m]  [3/5]  [12 queue]  [🎧 4] │
├─────────────────────────────────────────────────────────┤
│  (page-specific content rendered as children)           │
└─────────────────────────────────────────────────────────┘
```

- Greeting: time-based (morning/afternoon/evening) + user display name
- Weather badge: icon + temp in °C, fetched from wttr.in, cached 30 min, hidden on error
- All existing badges (reset countdown, song limit, queue count, jamming listeners) unchanged
- Works for both admin and regular user pages

## Weather Badge

- API: `wttr.in/Ho+Chi+Minh+City?format=j1` (no API key)
- Fetch on mount, cache in state, refresh every 30 min
- Display: weather icon + temperature (e.g. "☀️ 32°C")
- Graceful fallback: hide badge entirely if fetch fails
- Hardcoded location label: "Sala, HCMC"

## Pages Wrapped

- Dashboard (`/`) — header moves from inline to wrapper
- Leaderboard (`/leaderboard`) — gains shared header
- History (`/history`) — gains shared header
- Flagged (`/admin/flagged`) — gains shared header
- Blacklist (`/admin/blacklist`) — gains shared header
- Users (`/admin/users`) — gains shared header
- Settings (`/admin/settings`) — gains shared header

---

## Acceptance Criteria

- [ ] `PageWrapper` component extracts greeting + badges row from dashboard
- [ ] Weather badge shows current temp + icon for Ho Chi Minh City via wttr.in
- [ ] Weather badge hidden gracefully when API fails
- [ ] All 7 pages use `PageWrapper` as their outer wrapper
- [ ] Existing badges (reset, song limit, queue, jamming) render unchanged
- [ ] No backend changes
- [ ] No changes to admin broadcast controls
- [ ] No changes to song queue layout or styling
- [ ] TypeScript compiles cleanly (`pnpm -r typecheck`)
- [ ] Biome lint passes (`pnpm -r lint`)
