# QC Guideline - SilentiumFM

## What is SilentiumFM?

SilentiumFM is a team music voting and queue management web app. Team members submit YouTube songs, vote on a shared queue, and the top-voted songs play through server-side audio streaming. The app includes gamification (points, achievements, streaks, leaderboard), admin controls, Slack integration, and real-time updates.

## User Roles

There are two roles in the system:

- Regular User: Can submit songs, vote, flag inappropriate content, view leaderboard and history, earn achievements
- Admin: Everything a regular user can do, plus manage users, blacklist songs/genres, resolve flagged content, and control audio broadcast (play, pause, seek, stop)

The super-admin is defined by the `ADMIN_SLACK_ID` environment variable and always has admin access regardless of database settings.

## Application Pages

| Page | URL | Who Can Access | Purpose |
|------|-----|----------------|---------|
| Login | `/login` | Everyone | Slack OAuth login |
| Dashboard | `/` | Logged in users | Main page: stats, queue, add song form |
| History | `/history` | Logged in users | Browse past playlists by date |
| Leaderboard | `/leaderboard` | Logged in users | Rankings by week/month/all-time, achievements |
| Admin Dashboard | `/admin` | Admins only | Admin overview |
| Admin Users | `/admin/users` | Admins only | Manage user roles |
| Admin Blacklist | `/admin/blacklist` | Admins only | Block songs and genres |
| Admin Flagged | `/admin/flagged` | Admins only | Review flagged/suspended songs |
| Admin Settings | `/admin/settings` | Admins only | Daily song limit, YouTube cookies, binary management |
| Admin Extension | `/admin/extension` | Admins only | Browser extension setup guide |
| Demo / DevTool | `/devtool` | Logged in users | Demo mode controls, guided tours |

## Core Features and Test Scenarios

### Authentication (Slack OAuth)

How it works: Users log in via Slack OAuth. The app redirects to Slack, the user approves, and a session cookie is created. Sessions last 8 hours and auto-renew when less than 1 hour remains.

Test scenarios:
- User can log in via Slack and land on the dashboard
- Unauthenticated users are redirected to the login page
- Session expires after 8 hours of inactivity
- Protected pages (dashboard, history, leaderboard, admin) are not accessible without login
- Admin pages are not accessible by regular users

### Song Submission

How it works: Users paste a YouTube URL into the add song form. The app previews the song (title, thumbnail, duration). On submit, the song is added to today's queue. Each user can submit up to 5 songs per day.

Business rules:
- Daily limit: 5 songs per user
- Blacklisted songs cannot be submitted
- Blocked genres are rejected (when YouTube API key is configured)
- Duplicate YouTube URLs in today's active queue are rejected
- Points awarded: +5 for submitting a song

Test scenarios:
- Submit a valid YouTube URL and verify it appears in the queue
- Preview shows correct title, thumbnail, and duration before submitting
- Submitting a 6th song in a day shows the daily limit error
- Submitting a blacklisted song shows an error
- Submitting a duplicate URL (already in today's queue) shows an error
- Invalid URLs show validation error
- After submission, the queue updates in real-time for all connected users

### Voting

How it works: Users vote on songs in the queue. Each user gets one vote per song (toggle on/off). Songs are sorted by vote count (highest first). Voting awards points to the song submitter.

Business rules:
- One vote per user per song (toggle behavior)
- Points awarded to song owner: +2 per vote received
- Queue reorders in real-time based on vote count

Test scenarios:
- Vote on a song and verify the vote count increases
- Vote again on the same song to remove the vote (toggle)
- Verify the queue reorders when vote counts change
- Verify the song owner receives +2 points per vote
- Voting updates appear in real-time for all connected users

### Now Playing and Audio Streaming

How it works: The server extracts audio from YouTube via yt-dlp, transcodes it to Ogg Opus via FFmpeg, and streams it to all connected clients over HTTP. Admin controls which song plays. Songs play in vote-order (highest votes first). When a song finishes, the next song auto-advances.

Test scenarios:
- Now Playing bar shows the currently playing song with title and progress
- Audio plays through the browser when a song is streaming
- Progress bar reflects actual playback position
- When a song finishes, the next song in the queue starts automatically
- Multiple users hear the same song at roughly the same time (synchronized)

### Flagging Songs

How it works: Users can flag songs they find inappropriate, with an optional reason. When a song accumulates 5 flags, it is automatically suspended and removed from the queue. Admins can review and resolve flagged songs.

Business rules:
- Flag threshold: 5 flags triggers auto-suspension
- Users can unflag their own flags
- Suspended songs are removed from the active queue
- Song owner loses 5 points when their song is suspended

Test scenarios:
- Flag a song and verify the flag count increases
- Unflag a previously flagged song
- When 5 different users flag a song, verify it becomes suspended
- Suspended songs disappear from the active queue
- Admin can see suspended songs in the Flagged admin page
- Admin can reinstate or permanently remove flagged songs

### Lucky Skip

How it works: Each user gets 1 skip per week. Using it removes a song from the queue (the song they skip). This is useful for removing songs you dislike.

Business rules:
- Weekly limit: 1 skip per user
- Resets weekly

Test scenarios:
- Use the skip on a song and verify it is removed from the queue
- After using the skip, the button is disabled for the rest of the week
- Skip resets at the start of a new week

### Gamification (Points, Achievements, Streaks)

How it works: Users earn points through actions. Points contribute to leaderboard rankings. Achievements are badges earned for specific milestones. Streaks track consecutive days of participation.

Points system:
- +5 for submitting a song
- +2 for receiving a vote on your song
- +10 when your song is played
- -5 when your song is suspended (flagged)

Achievements (7 types):
- DJ of the Week: Most votes received on your songs
- Crowd Pleaser: Added the most popular song of the week
- Early Bird: First vote of the day, 5 days in a row
- Streak Master: Voted 30 consecutive days
- Music Explorer: Voted for 10 different genres
- Trendsetter: 3 songs you added reached #1
- Comeback Kid: Your song rose from bottom half to #1

Test scenarios:
- Submit a song and verify +5 points awarded
- Receive a vote and verify +2 points awarded
- Verify leaderboard shows correct rankings for week/month/all-time
- Verify achievements display on the leaderboard page
- Verify streak counter displays correctly (shows after 3+ days)

### Leaderboard

How it works: Shows top 20 users ranked by points. Supports three time periods: this week, this month, and all-time. Also displays recently earned achievements.

Test scenarios:
- Switch between week/month/all-time tabs and verify rankings change
- Verify top 20 users are displayed correctly
- Verify achievement badges show next to users who earned them
- Leaderboard updates in real-time when rankings change

### History

How it works: Archives daily playlists at midnight (UTC+7). Users can browse up to 30 past dates and see what songs were played on each day.

Test scenarios:
- View history page and see a list of past dates
- Select a date and verify the songs from that day are displayed
- Verify up to 30 past dates are available

### Admin: User Management

How it works: Admins can view all users and toggle admin status for other users.

Test scenarios:
- Admin sees a list of all registered users
- Admin can grant admin access to a regular user
- Admin can revoke admin access from another admin
- Regular users cannot access this page (403 or redirect)

### Admin: Blacklist Management

How it works: Admins can blacklist specific songs (by YouTube ID) and block entire genres. Blacklisted songs are removed from the queue and cannot be resubmitted. Blocked genres prevent songs of that genre from being added.

Available genres: Pop, Rock, Hip-Hop, R&B, Electronic, Jazz, Classical, Country, Metal, Heavy Metal, Death Metal, Reggae, Reggaeton, K-Pop, J-Pop, Latin, Indie, Alternative, Folk, Blues

Test scenarios:
- Admin adds a song to the blacklist and it disappears from the queue
- Trying to submit a blacklisted song shows an error
- Admin blocks a genre and songs of that genre cannot be submitted
- Admin unblocks a genre and songs of that genre can be submitted again
- Admin removes a song from the blacklist

### Admin: Flagged Songs

How it works: Admins review songs that have been flagged by users. They can view flag details (who flagged, reasons), then either reinstate the song or permanently remove it. Bulk actions are supported.

Test scenarios:
- Admin sees a list of all suspended/flagged songs
- Admin can view flag details (count, reasons, who flagged)
- Admin reinstates a song and it returns to the active queue
- Admin permanently removes a flagged song
- Bulk resolve: admin can act on multiple flagged songs at once

### Admin: Audio Broadcast Controls

How it works: Admins control the audio playback for all users. They can play a specific song, pause, resume, seek to a position, and stop playback entirely.

Test scenarios:
- Admin plays a specific song and all connected users hear it
- Admin pauses playback and all users see the paused state
- Admin resumes playback from where it was paused
- Admin seeks to a specific position in the song
- Admin stops playback entirely

### Slack Integration (/add Command)

How it works: Team members can add songs directly from Slack using the `/add` slash command in the configured music channel. The server verifies the Slack request signature (HMAC-SHA256) and uses the same song addition logic as the web app.

Test scenarios:
- `/add [youtube-url]` in the music channel adds the song to the queue
- The command only works in the configured music channel
- Daily song limits apply the same as web submissions
- Blacklisted songs and blocked genres are rejected
- A confirmation message is posted to the channel on success

### Listeners (Jamming List)

How it works: When users are listening to the audio stream, they appear as active listeners. The now-playing bar shows stacked avatars of current listeners (up to 3 shown).

Test scenarios:
- When a user starts listening, their avatar appears in the listener badge
- When a user stops listening, their avatar is removed
- Maximum 3 stacked avatars shown, with a "+N" count for additional listeners

### Admin: Settings

How it works: Admins can configure the daily song limit, upload YouTube cookies for yt-dlp authentication, and manage yt-dlp/FFmpeg binaries.

Test scenarios:
- Admin changes the daily song limit and the new limit takes effect
- Admin uploads YouTube cookies file (max 100KB)
- Cookie validation runs against a test video

### Daily Reset

How it works: At midnight UTC+7 (Ho Chi Minh timezone), the system automatically resets. All active songs become "played", the playlist is archived to history, and user streaks are updated.

Test scenarios:
- After midnight, today's queue is empty
- Yesterday's songs appear in the history page
- User streaks are correctly updated (incremented or reset)

### Demo Mode

How it works: An isolated sandbox environment with pre-seeded data (5 fake users, 13 songs). Uses an in-memory database so it does not affect production data. Guided tours walk users through features using step-by-step overlays.

Guided tour flows:
- Submit a Song
- Vote on Songs
- Explore Leaderboard
- Flag a Song
- Admin: Flagged Songs
- Admin: Blacklist Genres

Test scenarios:
- Start demo mode and verify seed data loads (5 users, 13 songs)
- Guided tours step through correctly without errors
- Demo actions do not affect real production data
- Stop demo mode and verify return to normal state

## Real-Time Behavior

The app uses Socket.IO for live updates. When one user takes an action, all connected users see the result without refreshing.

Events to verify:
- `queue:updated`: Vote changes, song added/removed - queue reorders live
- `song:added`: New song appears in all users' queues instantly
- `nowplaying:changed`: Now-playing bar updates for all users
- `leaderboard:updated`: Rankings refresh when points change
- `queue:reset`: Queue clears at midnight for all users
- `audio:ready/paused/seeked/finished`: Audio state syncs across all clients

How to test real-time:
- Open the app in two separate browser sessions (two different users)
- Perform an action in one session (e.g., submit a song, vote)
- Verify the other session updates within 1-2 seconds without page refresh

Fallback: If Socket.IO disconnects, TanStack Query polls the server every 60 seconds as a backup.

## Automation Testing with Playwright

### Environment Setup

Base URL: `https://127.0.0.1:3000` (HTTPS with self-signed certificate)

Important: Always use `127.0.0.1`, never `localhost`. The Slack OAuth redirect is configured for `127.0.0.1` only.

### Handling Self-Signed Certificates

The dev server uses HTTPS with a self-signed certificate. Playwright needs to ignore certificate errors:

```typescript
import { test, expect } from "@playwright/test";

test.use({
  ignoreHTTPSErrors: true,
});
```

Or in `playwright.config.ts`:

```typescript
import { defineConfig } from "@playwright/test";

export default defineConfig({
  use: {
    baseURL: "https://127.0.0.1:3000",
    ignoreHTTPSErrors: true,
  },
});
```

### Authentication in Tests

The app supports dev-login mode (no Slack required) for testing. Use the `/auth/dev-login` route to create a test session without needing real Slack credentials.

```typescript
// Example: Log in as a test user
test("login via dev-login", async ({ page }) => {
  await page.goto("/auth/dev-login");
  // After dev-login, user should land on dashboard
  await expect(page).toHaveURL("/");
  await expect(page.locator("text=Dashboard")).toBeVisible();
});
```

### Example Test Cases

Song submission flow:

```typescript
test("submit a YouTube song", async ({ page }) => {
  // Navigate to dashboard (logged in)
  await page.goto("/");

  // Find the add song input and paste a YouTube URL
  const urlInput = page.getByPlaceholder(/youtube/i);
  await urlInput.fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");

  // Wait for preview to load (500ms debounce)
  await page.waitForTimeout(600);

  // Verify preview shows song info
  await expect(page.getByText(/Never Gonna Give You Up/i)).toBeVisible();

  // Click submit
  await page.getByRole("button", { name: /add|submit/i }).click();

  // Verify song appears in the queue
  await expect(page.getByText(/Never Gonna Give You Up/i)).toBeVisible();
});
```

Voting flow:

```typescript
test("vote on a song", async ({ page }) => {
  await page.goto("/");

  // Find a song in the queue and click the vote button
  const songCard = page.locator("[data-testid='song-card']").first();
  const voteButton = songCard.getByRole("button", { name: /vote/i });
  const initialCount = await songCard.getByTestId("vote-count").textContent();

  await voteButton.click();

  // Verify vote count increased
  const newCount = await songCard.getByTestId("vote-count").textContent();
  expect(Number(newCount)).toBe(Number(initialCount) + 1);
});
```

Real-time update verification:

```typescript
test("real-time queue update across sessions", async ({ browser }) => {
  // Create two separate sessions
  const context1 = await browser.newContext({ ignoreHTTPSErrors: true });
  const context2 = await browser.newContext({ ignoreHTTPSErrors: true });
  const page1 = await context1.newPage();
  const page2 = await context2.newPage();

  // Log in both users
  await page1.goto("https://127.0.0.1:3000/auth/dev-login");
  await page2.goto("https://127.0.0.1:3000/auth/dev-login");

  // Navigate both to dashboard
  await page1.goto("https://127.0.0.1:3000/");
  await page2.goto("https://127.0.0.1:3000/");

  // User 1 submits a song
  const urlInput = page1.getByPlaceholder(/youtube/i);
  await urlInput.fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  await page1.waitForTimeout(600);
  await page1.getByRole("button", { name: /add|submit/i }).click();

  // Verify song appears on User 2's page without refresh
  await expect(
    page2.getByText(/Never Gonna Give You Up/i)
  ).toBeVisible({ timeout: 5000 });

  await context1.close();
  await context2.close();
});
```

Admin actions:

```typescript
test("admin can blacklist a song", async ({ page }) => {
  // Log in as admin
  await page.goto("/auth/dev-login");
  await page.goto("/admin/blacklist");

  // Add a song to the blacklist
  // ... interact with blacklist UI

  // Verify the song cannot be submitted
  await page.goto("/");
  const urlInput = page.getByPlaceholder(/youtube/i);
  await urlInput.fill("https://www.youtube.com/watch?v=BLACKLISTED_VIDEO_ID");
  await page.waitForTimeout(600);

  // Expect an error message about blacklisted content
  await expect(page.getByText(/blacklist/i)).toBeVisible();
});
```

### Recommended Test Structure

Organize Playwright tests by feature area:

```
tests/
  e2e/
    auth.spec.ts           # Login, logout, session expiry
    song-submission.spec.ts # Add song, preview, daily limits
    voting.spec.ts          # Vote, unvote, queue reorder
    flagging.spec.ts        # Flag, unflag, auto-suspend
    skip.spec.ts            # Lucky skip usage and weekly reset
    leaderboard.spec.ts     # Rankings, period switching, achievements
    history.spec.ts         # Date browsing, past playlists
    admin-users.spec.ts     # User management, role toggling
    admin-blacklist.spec.ts # Song/genre blocking
    admin-flagged.spec.ts   # Flagged song review and resolution
    admin-audio.spec.ts     # Broadcast controls (play, pause, seek, stop)
    real-time.spec.ts       # Socket.IO live updates across sessions
    demo-mode.spec.ts       # Demo mode and guided tours
```

### Tips for Reliable Tests

- Use `waitForTimeout(600)` after filling the YouTube URL input (500ms debounce + buffer)
- Use `toBeVisible({ timeout: 5000 })` for real-time updates (Socket.IO may have slight delay)
- Always use `ignoreHTTPSErrors: true` for the self-signed certificate
- Use `127.0.0.1` not `localhost` in all URLs
- For admin tests, ensure the test user has admin privileges (set via `ADMIN_SLACK_ID` or `set-admin` API)
- The daily reset happens at midnight UTC+7 - account for timezone in time-sensitive tests

## Key Business Rules Summary

| Rule | Value |
|------|-------|
| Daily song limit per user | 5 |
| Flag threshold for auto-suspend | 5 flags |
| Weekly skip limit | 1 per user |
| Session duration | 8 hours |
| Session auto-renew threshold | < 1 hour remaining |
| Points: song submitted | +5 |
| Points: vote received | +2 |
| Points: song played | +10 |
| Points: song suspended | -5 |
| Leaderboard top N | 20 |
| History dates limit | 30 days |
| Streak display threshold | 3+ days |
| Daily reset timezone | UTC+7 (Ho Chi Minh) |
| Audio format | Ogg Opus, 48kHz, stereo, 160kbps |
