## File Tree

```
packages/shared/src/
  index.ts        Re-exports all
  types.ts        All shared types (User, Song, Vote, Achievement, etc.)
  constants.ts    40+ constants (DAILY_SONG_LIMIT, POINTS_*, SESSION_*, etc.)

packages/server/src/
  index.ts              Bun.serve() entry, Hono app, Socket.IO, health endpoint
  lib/config.ts         requireEnv helper, PORT, INTERNAL_API_SECRET, DATABASE_PATH
  lib/db.ts             bun:sqlite setup with WAL mode, AsyncLocalStorage proxy for demo/prod DB routing
  lib/db-schema.ts      7 migration versions (tables, indexes, columns)
  lib/middleware.ts      Auth + admin middleware (session validation, admin check, demo routing)
  lib/achievements.ts    Achievement checking logic (7 badge types)
  lib/add-song.ts        Core song addition (YouTube extraction, limits, blacklist check)
  lib/audio-advance.ts   Audio playback auto-advance logic
  lib/audio-clients.ts   Connected audio client tracking
  lib/broadcast.ts       Socket.IO event broadcasting helpers
  lib/demo-db.ts         In-memory SQLite database for demo mode
  lib/demo-seed-data.ts  Seed data for demo sessions
  lib/ffmpeg-pipeline.ts FFmpeg transcoding pipeline (YouTube → Ogg Opus)
  lib/io.ts              Socket.IO server instance
  lib/now-playing.ts     Queue auto-advance logic (checkNowPlaying)
  lib/points.ts          Points transaction system (award, clawback)
  lib/reset-notifications.ts Daily reset notification helpers
  lib/reset-scheduler.ts Daily queue reset, streak updates, history archival
  lib/slack-notify.ts    Slack message sending
  lib/slack-verify.ts    Slack signature verification (HMAC-SHA256)
  lib/stream-session.ts  Active FFmpeg stream session management
  lib/time.ts            HCM timezone helpers (UTC+7)
  lib/youtube.ts         YouTube Data API metadata fetching
  lib/yt-dlp.ts          yt-dlp audio source URL extraction
  routes/internal.ts     All internal POST routes (45+ endpoints)
  routes/slack.ts        /add slash command handler
  routes/audio.ts        GET /audio/stream — HTTP chunked Ogg Opus audio stream

packages/web/src/
  routes/__root.tsx       Root layout (QueryClientProvider, head, fonts)
  routes/login.tsx        Slack OAuth login page
  routes/auth/slack.tsx   Redirect to Slack OAuth
  routes/auth/callback.tsx OAuth callback → session cookie
  routes/auth/dev-login.tsx Dev-only login (no Slack required)
  routes/_app.tsx         Protected layout (sidebar, auth guard, NowPlayingBar)
  routes/_app/index.tsx   Dashboard (stats, playlist queue, add song — all in one page)
  routes/_app/history.tsx  Song history by date
  routes/_app/leaderboard.tsx Leaderboard (period tabs, achievements)
  routes/_app/devtool.tsx  DevTool / Demo mode control
  routes/_app/admin/index.tsx    Admin dashboard
  routes/_app/admin/users.tsx    User management
  routes/_app/admin/blacklist.tsx Song/genre blocking
  routes/_app/admin/flagged.tsx  Flagged song review
  routes/_app/admin/extension.tsx Extension setup guide
  components/AddSongSection.tsx   Song submission form
  components/AdminBroadcastControls.tsx Admin audio playback controls
  components/AudioPlayer.tsx      Ogg Opus audio stream player (WebAudio API)
  components/BlockButton.tsx      Admin genre/song blocking
  components/DemoBanner.tsx       Demo mode indicator banner
  components/FlagButton.tsx       User song flagging
  components/FlagModal.tsx        Flagging reason modal
  components/GuidedDemoDriver.tsx driver.js guided tour wrapper
  components/GuidedDemoFlowPicker.tsx Demo tour flow selector
  components/LuckySkipButton.tsx  Weekly skip button
  components/ModalOverlay.tsx     Reusable modal backdrop
  components/NowPlayingBar.tsx    Now-playing bar with seek controls
  components/PlaylistQueueSection.tsx Vote-sorted queue display
  components/ReplayConfirmModal.tsx Replay mode confirmation
  components/SeekProgressBar.tsx  Audio seek progress indicator
  components/Sidebar.tsx          Main navigation
  components/Skeleton.tsx         Loading skeleton placeholder
  components/SkipModal.tsx        Skip confirmation dialog
  components/Toggle.tsx           Reusable toggle switch
  components/UnflagModal.tsx      User unflag confirmation
  hooks/useAudioPlayer.ts   WebAudio API playback controller
  hooks/useAudioStream.ts   Ogg Opus HTTP stream consumer
  hooks/usePlayController.ts Playback state coordination
  hooks/useRealtimeQueue.ts  Socket.IO queue sync hook
  contexts/NowPlayingContext.tsx Now-playing state provider
  lib/admin.ts           Admin management APIs
  lib/audio-autostart.ts Audio stream auto-start logic
  lib/auth.ts            Slack OAuth + session management
  lib/blacklist.ts       Blacklist operations
  lib/demo.ts            Demo mode client operations
  lib/flags.ts           Flagging operations
  lib/format.ts          Text formatting helpers
  lib/guided-demo-context.tsx Guided demo React context
  lib/guided-demo-flows.ts   Demo tour step definitions
  lib/history.ts         Song history browsing
  lib/internal-api.ts    forwardToServer() proxy
  lib/leaderboard.ts     Leaderboard queries
  lib/playlist.ts        Playlist operations
  lib/query-client.ts    TanStack Query setup (60s staleTime, refetchOnWindowFocus: false)
  lib/query-utils.ts     Query key and invalidation helpers
  lib/skips.ts           Lucky skip operations
  lib/socket.ts          Socket.IO client listener
  lib/songs.ts           Song operations
  lib/voting.ts          Vote operations
  lib/youtube.ts         YouTube preview/metadata
  router.tsx             TanStack Router setup
  routeTree.gen.ts       Auto-generated route tree (do not edit)
  styles/app.css         Tailwind CSS v4 with custom design tokens (dark theme, Plus Jakarta Sans)
```

## Internal API Routes

All routes are `POST` on `localhost:3001/internal/*`, authenticated via `X-Internal-Secret` header. Defined in `packages/server/src/routes/internal.ts`.

### Auth
- `POST /internal/auth/me` — Validate session, return user data, renew expiring sessions
- `POST /internal/auth/exchange` — OAuth code → session (creates/updates user)
- `POST /internal/auth/logout` — Delete session
- `POST /internal/auth/dev-login` — Dev-only login bypass (no Slack required)

### Songs
- `POST /internal/songs/preview` — Check YouTube URL, return metadata + embeddability
- `POST /internal/songs/add` — Submit song (validates URL, enforces daily limit, broadcasts)
- `POST /internal/songs/search` — YouTube search by query string
- `POST /internal/songs/today-count` — Songs added today by user
- `POST /internal/songs/recent` — Last 10 submissions
- `POST /internal/songs/flag` — Flag a song with optional reason (5 flags → suspend)
- `POST /internal/songs/unflag` — User removing their own flag
- `POST /internal/songs/flag-count` — Get flag count for song

### Votes
- `POST /internal/votes/toggle` — Toggle vote on song (points, stats, broadcast)
- `POST /internal/votes/songs-today` — Songs voted on today by user
- `POST /internal/votes/my-votes-today` — Count of user's votes today

### Playlist
- `POST /internal/playlist/today` — Today's queue (active songs, replay fallback)
- `POST /internal/playlist/mark-played` — Mark song as played
- `POST /internal/playlist/report-unplayable` — Auto-blacklist on embed failure
- `POST /internal/playlist/now-playing` — Currently playing song

### Dashboard
- `POST /internal/dashboard/stats` — Today's stats (songs, votes, active users, streak, replay count)

### Skips
- `POST /internal/skips/use` — Use weekly skip on a song
- `POST /internal/skips/status` — Check if skip available this week

### Achievements
- `POST /internal/achievements/check` — Trigger achievement checking
- `POST /internal/achievements/user` — Get user's earned achievements

### Leaderboard
- `POST /internal/leaderboard/rankings` — Top 20 by period (week/month/all)
- `POST /internal/leaderboard/achievements` — Latest achievement metadata

### History
- `POST /internal/history/dates` — List 30 past dates with song counts
- `POST /internal/history/date` — Get snapshot for specific date

### Admin: Users
- `POST /internal/admin/users/list` — List all users
- `POST /internal/admin/users/set-admin` — Toggle admin status

### Admin: Blacklist
- `POST /internal/admin/blacklist/songs/list` — List blacklisted songs
- `POST /internal/admin/blacklist/songs/add` — Add song to blacklist
- `POST /internal/admin/blacklist/songs/remove` — Remove from blacklist
- `POST /internal/admin/blacklist/genres/list` — List blocked genres
- `POST /internal/admin/blacklist/genres/set` — Block/unblock genre

### Admin: Flagged
- `POST /internal/admin/flagged/list` — List suspended songs with flag counts
- `POST /internal/admin/flagged/resolve` — Remove or reinstate flagged song
- `POST /internal/admin/flagged/detail` — Get all flag entries for a song
- `POST /internal/admin/flagged/bulk-resolve` — Bulk action on multiple songs

### Admin: Playlist
- `POST /internal/admin/playlist/play-song` — Force-play a specific song
- `POST /internal/admin/playlist/pause` — Pause audio broadcast
- `POST /internal/admin/playlist/resume` — Resume audio broadcast
- `POST /internal/admin/playlist/seek` — Seek to position in current song
- `POST /internal/admin/playlist/stop` — Stop audio broadcast
- `POST /internal/admin/playlist/remove-song` — Remove song from queue

### Admin: Import
- `POST /internal/admin/songs/import-playlist` — Batch import YouTube playlist

### Demo
- `POST /internal/demo/start` — Start demo mode (creates in-memory DB)
- `POST /internal/demo/stop` — Stop demo mode (destroys demo DB)

### Audio Stream
- `GET /audio/stream` — HTTP chunked Ogg Opus audio stream (via `/audio/stream`)

### Public Slack Routes
- `POST /slack/commands/add` — Slack `/add [youtube-url]` slash command

## Validation Pattern

The server uses a tuple-return `validate<T>()` helper for Zod validation in route handlers:

```typescript
async function validate<T>(
  schema: ZodSchema<T>,
  c: { req: { json: () => Promise<unknown> } },
): Promise<[T, null] | [null, Response]>
```

Returns `[data, null]` on success, `[null, errorResponse]` on failure with a 400 status.

## Server Function Pattern

Web server functions use `createServerFn` from `@tanstack/react-start`:

```typescript
export const doSomething = createServerFn({ method: "POST" })
  .inputValidator(zodSchema)
  .handler(async ({ data }) => {
    return forwardToServer<ResultType>("/path", data);
  });
```

`forwardToServer()` in `packages/web/src/lib/internal-api.ts` sends HTTP POST to `http://localhost:3001/internal/{path}` with the `X-Internal-Secret` header. It throws on non-OK responses.

## Database

SQLite via `bun:sqlite` with WAL mode and foreign keys enabled. Database path configurable via `DATABASE_PATH` env var (default: `./data/music-player.db`). 7 schema migration versions run on startup via `runMigrations()`. Demo mode uses an in-memory SQLite database routed transparently via `AsyncLocalStorage` proxy in `db.ts`.

### Tables
- `users` — Slack profiles, admin flag, points, streak
- `sessions` — Active sessions with expiry, `is_demo` flag (V6)
- `songs` — Submitted songs (status: `active`/`suspended`/`blacklisted`/`removed`), `duration_seconds` (V5), `played` boolean (V7, for replay ordering)
- `votes` — Song votes (composite PK: song_id + user_id)
- `flags` — Song flags with reason (composite PK: song_id + user_id)
- `blacklisted_songs` — Admin-blocked songs by youtube_id
- `blocked_genres` — Admin-blocked genres
- `history` — Daily playlist snapshots (JSON)
- `skips` — Weekly skip usage tracking
- `achievements` — Earned badges (7 types)
- `point_events` — Points ledger with reason + ref_id
- `app_state` — Key-value store
- `_migrations` — Schema version tracking

Note: `played` is a separate column on `songs`, not a status value. Songs with `played = 1` sink to the bottom of the queue for replay mode ordering.

## Real-Time Communication

Socket.IO for server-to-client event broadcasts (14 events total):

### Queue Events
- `queue:updated` — Queue reordered (vote change, song added/removed)
- `song:added` — New song submitted
- `song:removed` — Song removed from queue
- `nowplaying:changed` — Now-playing song changed
- `leaderboard:updated` — Leaderboard data changed (debounced 500ms)
- `queue:reset` — Daily midnight reset

### Audio Events
- `audio:ready` — Audio stream ready for clients
- `audio:paused` — Audio stream paused (with position)
- `audio:seeked` — Audio seeked to new position
- `audio:finished` — Audio stream ended
- `audio:error` — Audio stream error

### Admin Events
- `flagged:updated` — Flagged songs list changed
- `blacklist:updated` — Blacklist changed
- `users:updated` — User list changed

Demo mode uses Socket.IO rooms (`io.to("demo")`) for isolated events. Clients join the demo room via `?demo=true` query param.

TanStack Query polling as fallback: 60s staleTime, `refetchOnWindowFocus: false`.

## Audio Streaming

Server-side audio pipeline: yt-dlp extracts audio source URL → FFmpeg transcodes to Ogg Opus → HTTP chunked transfer via `GET /audio/stream`. Clients connect via `fetch` with `ReadableStream`, decode with `ogg-opus-decoder`, and play through the WebAudio API. A jitter buffer manages smooth playback. Admin broadcast controls (play, pause, seek, stop) coordinate via socket events.

## Demo Mode

Isolated demo environment using an in-memory SQLite database. `AuthMiddleware` checks `sessions.is_demo` and routes requests to the demo DB via `AsyncLocalStorage`. `driver.js` powers guided demo tours with predefined flows. All demo socket events are scoped to a `"demo"` room.
