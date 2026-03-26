# Task 17 — Slack Bot: Notifications

**Phase:** 3 — Slack Bot
**Depends on:** 16 (slack-bot-add)
**Blocks:** —

---

## Goal

Post automated messages to the #music channel: Now Playing updates, midnight reset announcement, and daily summary.

---

## Notification Types

### 1. Now Playing
- **Trigger:** When the song at rank #1 changes (new song takes the top spot)
- **Message:**
  ```
  🎵 Now Playing: *{title}* — added by @{user_name}
  ```
- **When rank #1 changes:** detected by polling or triggered at song add/vote time
  - Simple approach: compare current rank #1 to previous rank #1 on each vote/add event
  - Store `current_now_playing_id` in a simple `app_state` table

### 2. Midnight Reset Announcement
- **Trigger:** Daily reset job (from task 06), right after archiving
- **Message:**
  ```
  🌅 Good morning! Today's playlist has been reset.
  Add your songs for today with /add [youtube-url] 🎵
  ```

### 3. Daily Summary
- **Trigger:** Daily reset job, posted BEFORE the reset (last thing before midnight)
- **Message:**
  ```
  📊 *Today's Recap*
  🏆 Top song: *{title}* with {n} votes (added by @{user_name})
  🎵 {total} songs played today
  👑 Most active: @{top_user} ({n} songs added)
  ```

---

## Implementation

### Slack Poster (packages/server/src/lib/slack-notify.ts)

```typescript
export async function postToMusic(text: string, blocks?: SlackBlock[]) {
  await fetch('https://slack.com/api/chat.postMessage', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.SLACK_BOT_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      channel: process.env.SLACK_MUSIC_CHANNEL_ID,
      text,
      blocks,
    }),
  })
}
```

### App State Table (for Now Playing tracking)

```sql
CREATE TABLE IF NOT EXISTS app_state (
  key    TEXT PRIMARY KEY,
  value  TEXT NOT NULL
);
-- Usage: INSERT OR REPLACE INTO app_state (key, value) VALUES ('now_playing_id', '42')
```

### Now Playing Change Detection

Called after every vote toggle and song add:
```typescript
async function checkNowPlayingChange() {
  const currentTop = await getRankedPlaylist(todayHCM())[0]
  const previousId = await getAppState('now_playing_id')

  if (currentTop && currentTop.id.toString() !== previousId) {
    await setAppState('now_playing_id', currentTop.id.toString())
    await postToMusic(`🎵 Now Playing: *${currentTop.title}* — added by @${currentTop.added_by_name}`)
  }
}
```

### Daily Reset Integration

Extend `runDailyReset()` from task 06:
```typescript
async function runDailyReset() {
  // 1. Post daily summary BEFORE reset
  await postDailySummary()

  // 2. Archive playlist (existing logic)
  // ...

  // 3. Post reset announcement AFTER archive
  await postToMusic('🌅 Good morning! Today\'s playlist has been reset...')

  // 4. Clear now_playing_id state
  await setAppState('now_playing_id', '')
}
```

---

## Acceptance Criteria

- [ ] Now Playing message posted when rank #1 song changes
- [ ] Midnight reset announcement posted at midnight HCM
- [ ] Daily summary includes correct top song, total songs, most active user
- [ ] Messages appear in correct #music channel
- [ ] Bot token used (not user token)
- [ ] Failures to post to Slack are logged but don't crash the server
- [ ] `pnpm -r typecheck` passes
