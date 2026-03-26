# Task 44 — Media Session API Integration

**Phase:** 6 — Polish
**Depends on:** —
**Blocks:** —
**Branch:** `fix/minor-path-1`

---

## Goal

Integrate the browser Media Session API so the app appears in system media controls (macOS Now Playing widget, Windows media overlay, keyboard media keys, Bluetooth headphone buttons). Show song metadata (title, submitter, thumbnail) in the OS widget. Play/pause media key toggles mute for all users. Next Track media key skips to the next song for admin/super admin only.

---

## Implementation

### New file: `packages/web/src/hooks/useMediaSession.ts`

A hook that:

1. **Sets `navigator.mediaSession.metadata`** with song title, artist (`@username`), and YouTube thumbnail artwork when a song is playing. Clears metadata when nothing is playing.

2. **Updates `navigator.mediaSession.playbackState`** to `"playing"`, `"paused"`, or `"none"` based on stream state and mute state.

3. **Registers action handlers:**
   - `play` / `pause` → calls a mute-toggle callback (all users)
   - `nexttrack` → calls a next-song callback (only registered for admin)

4. **Creates a silent `<audio>` element** playing a short silent audio data URI to activate the system media session (needed because raw Web Audio API alone may not trigger the OS media widget in some browsers).

### Modified file: `packages/web/src/components/NowPlayingBar.tsx`

- Call `useMediaSession()` with song metadata, mute/playing state, isAdmin flag, and callbacks for mute toggle and next song.

---

## Acceptance Criteria

- [ ] Song title, submitter name, and thumbnail appear in macOS Now Playing / Windows media overlay when audio is streaming
- [ ] Play/pause media key toggles mute for all users (admin and non-admin)
- [ ] Next Track media key triggers "play next song" for admin/super admin only
- [ ] Next Track media key does nothing for non-admin users
- [ ] Metadata clears when no song is playing
- [ ] Playback state updates correctly: playing when streaming and unmuted, paused when muted or stream paused, none when idle
- [ ] No regression in existing audio playback behavior
