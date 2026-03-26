# Task 69 — Admin Settings Staged Editor

**Phase:** 6 — Polish & UX
**Depends on:** 09 (admin-pages), 43 (admin-binary-updates), 48 (flag-threshold-setting), 51 (max-song-duration-setting), 56 (playback-schedule)
**Branch:** `feat/69-admin-settings-staged-editor`

---

## Goal

Redesign the `Settings` admin tab so it feels as polished and focused as the profile edit experience. The page should stop presenting every control as one long utility stack and instead start with a clean overview of settings groups, then let the admin open one focused editing surface at a time without changing any backend contracts or touching the other admin tabs.

---

## UI: Admin Settings (`/admin/settings`)

### Overview mode

- Keep the existing admin route and page shell.
- Add a clearer top-level Settings hub with four selectable groups: General, Playback Schedule, YouTube Cookies, and System Binaries.
- Each group appears as a polished card with concise helper copy and live status summary.
- The page should feel lighter, easier to scan, and visually closer to the profile page's clean view mode.

### Focused edit mode

- Selecting a group replaces the overview with a single focused editing panel in the same route.
- Include a back action to return to the overview.
- Reuse the existing section behavior and mutations where possible, but present them inside a more deliberate, better-spaced layout.
- The `General` group should use a single staged editor with local draft state and `Save` / `Cancel` actions instead of three fragmented inline forms.

### Navigation polish

- Keep `Users`, `Blacklist`, `Flagged`, and `Voice Bot` untouched.
- Add a small icon to the `Settings` tab label so it visually matches the `Voice Bot` tab treatment.

---

## Acceptance Criteria

- [ ] `Settings` opens in an overview mode with four grouped cards instead of one long form stack
- [ ] Opening a settings group shows one focused edit surface at a time in the same route
- [ ] The General settings group uses staged local edits with consistent `Save` and `Cancel` actions
- [ ] Playback Schedule, YouTube Cookies, and System Binaries remain functional after the UI redesign
- [ ] `Users`, `Blacklist`, `Flagged`, and `Voice Bot` routes are not changed
- [ ] The `Settings` tab in admin navigation includes an icon similar in treatment to `Voice Bot`
- [ ] Web tests cover the staged Settings interaction and admin nav icon rendering
