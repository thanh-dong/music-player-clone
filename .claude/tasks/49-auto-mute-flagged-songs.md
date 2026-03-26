# Task 49 — Auto-Mute Flagged Songs

Phase: 6 — Polish
Depends on: 07 (flagging), 33 (yt-dlp-audio-streaming)
Branch: `feat/49-auto-mute-flagged-songs`

---

## Goal

When the currently playing song has been flagged by the listening user, automatically mute audio and replace the desktop bottom now-playing bar with a takeover state. The takeover shows a muted message explaining why, a descriptive countdown of remaining time, and a progress bar. Unflagging restores normal playback immediately.

---

## UI: Takeover Bar (desktop bottom bar only)

When `user_flagged === true` on the now-playing song, the bottom `NowPlayingBar` switches to a full-bar takeover:

```
+-------------------------------------------+
| [mute-icon] This song is muted because    |
|             you flagged it                 |
| Ends in 2 min 34 sec                      |
| [=============================----------] |
+-------------------------------------------+
```

- Progress bar shows actual song progress (reuse `SeekProgressBar` or similar)
- Countdown updates every second in descriptive format: "2 min 34 sec", "45 sec", "0 sec"
- Mobile fullscreen player keeps normal controls (takeover applies to bottom bar only)
- No unmute button — mute is strictly enforced while flagged
- When user unflag the song while playing, normal bar restores immediately with volume restored

---

## Behavior

- On song start: if `user_flagged` is true, force volume to 0 and render takeover bar
- On flag action (while song is playing): mute immediately, switch to takeover bar
- On unflag action (while song is playing): restore previous volume, switch back to normal bar
- On song change: reset to normal behavior, check new song's `user_flagged` status
- Volume is forced to 0 via the existing `setVolume()` mechanism in `useAudioPlayer`
- Previous volume is preserved and restored on unflag or song change

---

## Affected Files

- `packages/web/src/components/NowPlayingBar.tsx` — add conditional takeover rendering
- `packages/web/src/hooks/useAudioStream.ts` or `useAudioPlayer.ts` — force volume to 0 when flagged
- `packages/web/src/hooks/useStreamProgress.ts` — expose remaining time for countdown
- `packages/web/src/lib/playlist.ts` — confirm `user_flagged` is returned on now-playing data
- `packages/server/src/routes/internal/playlist.ts` — confirm now-playing query includes `user_flagged`
- New utility: `formatTimeRemaining(seconds: number): string` for descriptive countdown

---

## Acceptance Criteria

- [ ] When a flagged song plays, audio is muted and takeover bar is shown
- [ ] Takeover bar displays muted message and descriptive countdown (e.g. "2 min 34 sec")
- [ ] Progress bar shows actual song progress within takeover bar
- [ ] Flagging the currently-playing song mutes immediately without page reload
- [ ] Unflagging the currently-playing song restores volume and normal bar immediately
- [ ] Mobile fullscreen player is unaffected (keeps normal controls)
- [ ] Previous volume level is preserved and restored after song ends or user unflag
- [ ] Song transitions reset the mute state correctly
