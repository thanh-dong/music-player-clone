# Task 56 — Configurable Playback Schedule

**Phase:** 6 — Admin Controls
**Depends on:** 30 (admin-settings-song-limit), 28 (auto-advance)
**Branch:** `feat/56-playback-schedule`

---

## Goal

Add an Admin Settings section that lets admins define daily time windows during which music is allowed to auto-play. Outside these windows, auto-advance is blocked and the queue remains intact. Admins can still manually start playback outside a window but receive a confirmation warning. The scheduler fires at window boundaries using a self-rescheduling setTimeout chain (same pattern as `reset-scheduler.ts`) — no new dependencies.

---

## Data Model

### Schema V16 — new table

```sql
CREATE TABLE playback_windows (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  start_time       TEXT NOT NULL,   -- "HH:MM" 24h
  end_time         TEXT NOT NULL,   -- "HH:MM" 24h
  sort_order       INTEGER NOT NULL DEFAULT 0
)
```

### `app_state` keys (no new migration needed)

| Key | Values | Default |
|-----|--------|---------|
| `schedule_enabled` | `"true"` / `"false"` | `"false"` |
| `schedule_timezone` | IANA string e.g. `"Asia/Ho_Chi_Minh"` | existing `HCM_TIMEZONE` constant |
| `schedule_finish_current_song` | `"true"` / `"false"` | `"true"` |

---

## Server Lib — `packages/server/src/lib/playback-schedule.ts` (new)

Isolated from `reset-scheduler.ts`. Owns all schedule logic.

### Functions

**`isWithinSchedule(): boolean`**
- If `schedule_enabled !== "true"` → return `true` (always allow, safe default)
- Load windows from DB, get current time in `schedule_timezone`
- Return `true` if current HH:MM falls inside any window `[start_time, end_time)`

**`validateWindows(windows): ValidationError | null`**
- `start_time < end_time` (no cross-midnight)
- No overlapping ranges
- Minimum 5-minute gap between end of one window and start of next
- Returns null if valid, error message if not

**`schedulePlaybackWindows(): void`**
- Clears any active handles (stored in module-level `Map<string, Timer>`)
- Loads windows from DB + config
- For each window, schedules two timers:
  - At `start_time` → calls `checkNowPlaying()` to kick off playback
  - At `end_time` → if `finish_current_song = false`: calls `stopAudio()` + `broadcastAudioFinished()` + `broadcastNowPlayingChanged(null)`; if `true`: no-op (guard in `checkNowPlaying` blocks next auto-advance naturally)
- Each timer is self-rescheduling (re-arms for next day after firing)
- Called on server startup and whenever admin saves schedule changes

**`cancelPlaybackSchedule(): void`**
- Clears all active handles (used when schedule is disabled)

### Guard in `now-playing.ts`

Single addition at top of `checkNowPlaying()`:
```ts
if (!isWithinSchedule()) {
  console.log("[now-playing] Outside playback schedule, skipping advance");
  return;
}
```

---

## Server Routes — `packages/server/src/routes/internal/admin-schedule.ts` (new)

```
GET  /internal/admin/schedule
     → { enabled, timezone, finish_current_song, windows: [{ id, start_time, end_time, sort_order }] }

PUT  /internal/admin/schedule/config
     body: { enabled?, timezone?, finish_current_song? }
     → re-arms or cancels scheduler

POST /internal/admin/schedule/windows
     body: { start_time, end_time }
     → validateWindows against full set, insert, re-arm scheduler

PUT  /internal/admin/schedule/windows/:id
     body: { start_time?, end_time?, sort_order? }
     → validateWindows against full set (excluding current id), update, re-arm scheduler

DELETE /internal/admin/schedule/windows/:id
     → delete, re-arm scheduler

PUT  /internal/admin/schedule/windows/reorder
     body: { order: [{ id, sort_order }] }
     → bulk update sort_order
```

All write routes call `schedulePlaybackWindows()` or `cancelPlaybackSchedule()` after DB write.

### Admin manual play bypass — `admin-playback.ts`

In `POST /playlist/play-song`, before existing `isPlaybackBlocked()` check:
```ts
if (isWithinSchedule() === false && !data.force_outside_schedule) {
  return c.json({ success: false, error: "Outside playback window", outside_schedule: true }, 409)
}
```
Schema adds optional `force_outside_schedule: z.boolean().optional().default(false)` to `playSongSchema`.

---

## Web — Admin Settings (`settings.tsx`)

New `PlaybackScheduleSection` component (same card pattern as existing sections).

### Controls

- **Enable toggle** — calls `PUT /config { enabled }`; when disabled, hides the rest of the section
- **Finish current song toggle** — calls `PUT /config { finish_current_song }`
- **Timezone display** — read-only label showing configured timezone
- **Window list** — sorted by `sort_order`; each row: `HH:MM – HH:MM` + Edit + Delete buttons
- **Add window form** — two `<input type="time">` fields (24h), inline validation error on submit
- **Timeline preview** — horizontal bar (0h–24h) with colored blocks for each window; today's current time shown as a marker line

### Manual play outside window

`admin-playback.ts` already has a `force_replay` confirm pattern. Extend:
- If API returns `outside_schedule: true` → show dialog: *"Outside scheduled window. Start playback anyway?"*
- On confirm → retry with `force_outside_schedule: true`

### Server function (web proxy)

```
getSchedule()      → GET /internal/admin/schedule
updateScheduleConfig()
addWindow()
updateWindow()
deleteWindow()
reorderWindows()
```

---

## Edge Cases

| Case | Behavior |
|------|----------|
| Schedule disabled | `isWithinSchedule()` returns `true` → existing behavior unchanged |
| No windows configured but enabled | `isWithinSchedule()` returns `false` → nothing plays |
| Server restart mid-window | `schedulePlaybackWindows()` called on startup; `isWithinSchedule()` returns `true`; `checkNowPlaying()` called immediately |
| Song crossing window end, `finish_current_song = true` | Timer fires at end → no-op; current song completes; next auto-advance blocked by guard |
| Song crossing window end, `finish_current_song = false` | Timer fires at end → `stopAudio()` + broadcasts |
| Daily reset at midnight (midnight is never inside a window) | Reset fires normally; playback does not resume until next window start timer fires |
| Overlapping window attempt | `validateWindows` returns 400 with field-level error |
| < 5min gap attempt | Same |
| Queue empty at window start | `checkNowPlaying()` finds empty queue, logs and exits cleanly |
| Voting/queueing outside window | Unaffected — only auto-advance is gated |
| Demo mode | `isWithinSchedule()` always returns `true` for demo sessions (pass `isDemoSession` flag) |

---

## Manual Testing (Docker)

```bash
# Enter container
docker exec -it <container> sh

# Set time to 1 min before a window start (e.g. 09:14)
date -s "09:14:00"
# → watch server logs for scheduler firing at 09:15
# → confirm music auto-starts

# Set time to 1 min before window end (e.g. 11:14)
date -s "11:14:00"
# → at 11:15: confirm stop behavior matches finish_current_song toggle

# Midnight boundary
date -s "23:59:00"
# → daily reset fires; confirm no playback after reset

# Overlap validation
# → add window 09:00-11:00, try adding 10:00-12:00 → expect 400

# Gap validation
# → add window 09:00-11:00, try adding 11:03-13:00 → expect 400 (< 5min gap)

# Disable schedule
# → toggle off → music plays regardless of time
```

---

## Acceptance Criteria

- [ ] Admin can create windows with `HH:MM` start/end (24h)
- [ ] Overlapping windows are rejected with a clear error
- [ ] Windows with < 5min gap are rejected with a clear error
- [ ] `schedule_enabled = false` restores original always-play behavior
- [ ] Auto-advance does not fire outside configured windows
- [ ] Music auto-starts at window start time if queue is non-empty
- [ ] `finish_current_song = true`: current song completes before stopping at window end
- [ ] `finish_current_song = false`: playback stops immediately at window end
- [ ] Admin manual play outside window shows confirmation dialog
- [ ] Daily reset at midnight is unaffected
- [ ] Demo sessions are unaffected by schedule
- [ ] Server restart mid-window resumes correct allow/block state
- [ ] Queue and voting work normally outside windows
