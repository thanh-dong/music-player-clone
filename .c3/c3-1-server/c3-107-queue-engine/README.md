# c3-107: Queue Engine

> Part of [C3-1: API Server](../README.md)

## Overview

| Aspect | Value |
|--------|-------|
| **Code Location** | `packages/server/src/lib/add-song.ts`, `now-playing.ts`, `audio-advance.ts`, `reset-scheduler.ts` |
| **Daily Limit** | 5 songs per user |
| **Reset Time** | Midnight HCM (UTC+7) |

Core queue management: song submission with validation, automatic now-playing progression, audio finish handling, and daily reset scheduling.

## Component Diagram

```mermaid
flowchart TB
    subgraph c3_107["c3-107: Queue Engine"]
        ADD_SONG["addSongCore()\n(submission pipeline)"]
        NOW_PLAYING["checkNowPlaying()\n(auto-advance)"]
        ADVANCE["handleAudioFinished()\n(cleanup + next)"]
        RESET["scheduleDailyReset()\n(midnight HCM)"]
    end

    c3_102["c3-102 Database"]
    c3_103["c3-103 Real-Time"]
    c3_104["c3-104 Audio Pipeline"]
    c3_106["c3-106 Gamification"]

    ADD_SONG --> c3_102
    ADD_SONG --> c3_106
    ADD_SONG --> c3_103
    ADD_SONG --> NOW_PLAYING
    NOW_PLAYING --> c3_104
    NOW_PLAYING --> c3_103
    ADVANCE --> c3_102
    ADVANCE --> c3_106
    ADVANCE --> NOW_PLAYING
    RESET --> c3_102
    RESET --> c3_103
    RESET --> c3_106
```

## Song Submission Pipeline

`addSongCore(slackId, { youtube_url, genre? })` validates and adds a song:

1. Parse YouTube URL → extract video ID
2. Check blacklist (by youtube_id)
3. Check duplicate (same youtube_id today)
4. Fetch metadata (YouTube Data API → oEmbed fallback)
5. Auto-detect genre from video tags
6. Check genre blocklist
7. Check daily limit (5/day, waived for admins)
8. Insert song + auto-vote by submitter
9. Award `POINTS_SONG_SUBMITTED` (+5)
10. Check `song_submitted` achievements
11. Broadcast queue + leaderboard updates
12. Trigger `checkNowPlaying()` (if queue was empty)

### URL Patterns Supported

```
youtube.com/watch?v=ID
youtu.be/ID
youtube.com/embed/ID
```

## Now-Playing Auto-Advance

`checkNowPlaying()` triggers when the queue may have a new top song:

1. Skip if audio is still playing or processing
2. Query top-ranked song for today
3. Skip if same song as cached `now_playing_id`
4. Save `now_playing_id` to `app_state`
5. Post to Slack #music channel (fire-and-forget)
6. Broadcast `nowplaying:changed`
7. Call `playAudio()` to start FFmpeg

## Audio Finish Handling

`handleAudioFinished()` runs when FFmpeg completes:

### Phase 1: Cleanup
1. Find finished song (via `now_playing_id` or rank #1 fallback)
2. Award `POINTS_SONG_PLAYED` (+10, deduplicated via `ref_id`)
3. Mark `played = 1`, delete votes, bump `created_at` (sinks song)
4. Clear `now_playing_id`

### Phase 2: Advance
- Call `checkNowPlaying()` to start next song

## Daily Reset

`scheduleDailyReset()` runs at midnight HCM timezone:

```mermaid
sequenceDiagram
    participant Scheduler
    participant DB as c3-102 Database
    participant Slack as c3-108 Slack
    participant Achieve as c3-106 Gamification
    participant RT as c3-103 Real-Time

    Scheduler->>Slack: Post daily summary
    Scheduler->>DB: Archive queue to history (JSON)
    Scheduler->>DB: Update user streaks
    Scheduler->>Achieve: checkAchievements("daily_reset")
    Note over Scheduler: Monday only:
    Scheduler->>Achieve: checkAchievements("weekly_reset")
    Scheduler->>Slack: Post reset announcement
    Scheduler->>DB: Clear now_playing_id
    Scheduler->>RT: broadcastQueueReset()
    Scheduler->>Scheduler: Reschedule for next midnight
```

## Dependencies

| Depends On | Purpose |
|------------|---------|
| c3-102 Database | Song, vote, history, app_state data |
| c3-103 Real-Time | Broadcast queue and leaderboard events |
| c3-104 Audio Pipeline | Trigger playback, check playing state |
| c3-106 Gamification | Award points, check achievements |

| Depended By | Purpose |
|-------------|---------|
| c3-101 HTTP API | Song submission and playlist endpoints |
| c3-108 Slack | Slash command song submission |
