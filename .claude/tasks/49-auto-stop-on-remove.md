# Task 49 — Auto-Stop Playing Song on Queue Removal

**Phase:** 6 — Polish & Reliability
**Depends on:** —
**Branch:** `feat/49-auto-stop-on-remove`

---

## Goal

When an admin removes a song from the queue that is currently playing, the server should immediately stop the audio stream and auto-advance to the next top-voted song. Currently, removing the now-playing song marks it as `removed` in the DB but leaves the FFmpeg stream running until it finishes naturally.

---

## Server Routes

**Modified:** `POST /internal/admin/playlist/remove-song`

After marking the song as `removed`, check if it matches `now_playing_id` in `app_state`. If it does:
1. Call `stopAudio()` to kill the FFmpeg stream
2. Clear `now_playing_id` via `setAppState("now_playing_id", "")`
3. Call `checkNowPlaying(postToMusic, { isAutoAdvance: true })` to immediately start the next top-voted song

---

## Acceptance Criteria

- [ ] Removing the currently playing song stops the audio stream immediately
- [ ] The next top-voted active song begins playing automatically after removal
- [ ] Removing a non-playing song from the queue has no effect on playback
- [ ] If the queue is empty after removal, audio stops and no new song starts
- [ ] `broadcastSongRemoved` and `broadcastQueueUpdated` still fire as before
- [ ] Playback-blocked state (binary update in progress) is respected — `checkNowPlaying` returns early
