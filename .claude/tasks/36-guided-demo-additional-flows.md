# Task 36 — Guided Demo: Additional Flows

**Phase:** 4 — Polish & Demo
**Depends on:** 35 (guided-demo-mode)
**Branch:** `feat/36-guided-demo-additional-flows`

---

## Goal

Add 5 new guided demo flows to the existing Driver.js-based tour system, expanding coverage from 3 flows (Submit a Song, Vote on Songs, Explore Leaderboard) to 8 total flows. New flows cover: flagging songs, browsing history, admin flagged song review, admin blacklist & genre control, and now playing controls. This requires adding `data-demo-target` attributes to new components, defining flow steps, and updating shared constants/types.

---

## New Flows

### Flow 4: "Flag a Song" (4 steps) — Regular users
1. **Playlist queue** — highlight the queue, explain that inappropriate songs can be flagged
2. **Flag button** — highlight a flag button on a song row, explain the flagging system
3. **Flag modal** — (user clicks flag) highlight the modal with reason input, explain 5-flag suspension threshold
4. **Queue update** — highlight the queue again, show the flagged indicator

### Flow 5: "Browse History" (4 steps) — Regular users
1. **Sidebar nav** — highlight the History nav item, navigate to `/history`
2. **Date list** — highlight the date sidebar, explain past playlist archives
3. **Date selection** — highlight a specific date entry, user clicks to load snapshot
4. **Snapshot panel** — highlight the song list for that day, explain the archive view with ranks and votes

### Flow 6: "Admin: Review Flagged Songs" (5 steps) — Admins
1. **Sidebar nav** — highlight Flagged nav, navigate to `/admin/flagged`
2. **Suspended section** — highlight suspended songs (5+ flags), explain auto-suspension
3. **Under Watch section** — highlight monitored songs, explain early warning
4. **Song actions** — highlight reinstate/remove buttons, explain admin decisions
5. **Toolbar** — highlight bulk selection toolbar, explain batch operations

### Flow 7: "Admin: Blacklist & Genres" (5 steps) — Admins
1. **Sidebar nav** — highlight Blacklist nav, navigate to `/admin/blacklist`
2. **Block Song button** — highlight the header "Block Song" button, explain permanent blocking
3. **Blocked Songs panel** — highlight the list, explain unblocking with X button
4. **Genre Control panel** — highlight genre toggles, explain genre-based filtering
5. **Allowed Genres** — highlight allowed genres chips, show which genres pass through

### Flow 8: "Now Playing Controls" (5 steps) — Regular users
1. **Now Playing bar** — highlight the full bar, introduce the audio player
2. **Song info** — highlight left section with thumbnail/title, explain what's playing
3. **Play/Pause button** — highlight the center control, explain playback
4. **Progress bar** — highlight the progress section, explain time tracking
5. **Volume controls** — highlight mute + slider, explain volume management

---

## New `data-demo-target` Attributes Needed

| Component | Target Name | Element |
|-----------|-------------|---------|
| PlaylistQueueSection.tsx | `playlist-flag-button` | FlagButton in queue row |
| FlagModal.tsx | `flag-modal` | Modal container |
| FlagModal.tsx | `flag-modal-reason` | Textarea input |
| FlagModal.tsx | `flag-modal-confirm` | "Flag Song" button |
| history.tsx | `history-date-list` | Date list sidebar |
| history.tsx | `history-date-item` | First date button |
| history.tsx | `history-snapshot` | Snapshot panel |
| admin/flagged.tsx | `flagged-suspended` | Suspended songs section |
| admin/flagged.tsx | `flagged-under-watch` | Under Watch section |
| admin/flagged.tsx | `flagged-song-actions` | Action buttons on first row |
| admin/flagged.tsx | `flagged-toolbar` | Filter/bulk action toolbar |
| admin/blacklist.tsx | `blacklist-block-button` | "Block Song" header button |
| admin/blacklist.tsx | `blacklist-songs-panel` | Blocked songs list |
| admin/blacklist.tsx | `blacklist-genres-panel` | Genre control panel |
| admin/blacklist.tsx | `blacklist-allowed-genres` | Allowed genres chips |
| NowPlayingBar.tsx | `now-playing-info` | Song info section (left) |
| NowPlayingBar.tsx | `now-playing-play-button` | Play/pause button |
| NowPlayingBar.tsx | `now-playing-progress` | Progress bar section |
| NowPlayingBar.tsx | `now-playing-volume` | Volume control section |

---

## Acceptance Criteria

- [ ] 5 new flow IDs added to `GUIDED_DEMO_FLOWS` constant and `GuidedDemoFlowId` type
- [ ] All 19 new `data-demo-target` attributes added to respective components
- [ ] 5 new flow definitions added to `GUIDED_FLOWS` array in guided-demo-flows.ts
- [ ] Flow picker modal shows all 8 flows (with appropriate icons)
- [ ] New icons added for new flows (Flag, Clock, ShieldAlert, Ban, Headphones)
- [ ] All flows navigate to correct routes when steps require different pages
- [ ] Type-check passes (`pnpm -r typecheck`)
- [ ] Lint passes (`pnpm lint`)
- [ ] Each flow can be started, stepped through, and exited cleanly in demo mode
