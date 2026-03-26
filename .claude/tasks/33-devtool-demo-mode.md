# Task 33 — DevTool Demo Mode

**Phase:** 5 — Quality of Life
**Depends on:** —
**Branch:** `feat/33-devtool-demo-mode`

---

## Goal

Add a fully sandboxed demo mode ("DevTool") so any logged-in user can experience the complete app with pre-loaded test data before the production release. When activated, a separate SQLite database (`demo.db`) is seeded with rich, realistic data (real YouTube songs, fake users, votes, achievements, history). Server middleware transparently routes all requests to the demo DB while the user's session is flagged as demo. Socket.IO events are isolated so demo actions don't leak to non-demo users.

---

## Architecture

### Data Flow

```
/devtool page  →  "Launch Demo" button
                      ↓
              POST /internal/demo/start
                      ↓
              Server seeds demo.db (fresh each time)
              Sets is_demo=1 on user's session in prod.db
                      ↓
              Redirect to / (dashboard)
                      ↓
              All subsequent requests carry demo flag
              → demo middleware routes to demo.db
                      ↓
              "Exit Demo" → clears flag, back to real data
```

### Key Principles

- **Sessions always live in prod.db** — only the `is_demo` flag on the session determines routing
- **Demo middleware** sits after auth middleware, swaps the DB connection on the Hono context
- **Route handlers unchanged** — they use `c.get('db')` and don't know which DB they're hitting
- **Socket.IO isolation** — demo users join `demo:{userId}` rooms; broadcasts scoped accordingly
- **Demo DB location** — same directory as prod DB with `-demo` suffix (e.g. `data/music.db` → `data/music-demo.db`)

---

## Server Routes

| Route | Method | Purpose |
|---|---|---|
| `/internal/demo/start` | POST | Seed demo.db fresh, set `is_demo=1` on session, return demo user identity |
| `/internal/demo/stop` | POST | Set `is_demo=0` on session |

---

## UI: Screen 1 — DevTool Page (`/devtool`)

- Accessible from sidebar navigation (new link visible to all users)
- Explains what demo mode is: "Try SilentiumFM with sample data — explore all features without affecting real data"
- Lists what's included (songs, users, voting, leaderboard, achievements)
- **"Launch Demo"** button → calls `startDemo` server function → redirects to `/`
- If already in demo mode: shows **"Exit Demo"** button instead

## UI: Demo Mode Banner

- Persistent amber/yellow banner at the top of the app on every page while in demo mode
- Text: "Demo Mode — You're using sample data" with an "Exit" link/button
- Clicking "Exit" calls `stopDemo` → redirects to `/devtool` or `/`

## UI: Sidebar Navigation

- New "DevTool" item in sidebar nav, below existing items, above admin section

---

## Test Data — Demo Dataset

### Users (5 fake + 1 real)

| User | Role | Profile |
|---|---|---|
| The logged-in user | member | Real Slack name/avatar mapped into demo DB |
| DJ Phoenix | member | Active submitter, high points |
| Melody Queen | member | Top voter, achievement collector |
| Bass Drop | member | Moderate activity, some flags given |
| Chill Vibes | member | Casual user, low activity |
| Demo Admin | admin | Showcases admin features |

### Songs (12-15 real YouTube videos)

| State | Count | Description |
|---|---|---|
| Now playing | 1 | Popular, recognizable song |
| In queue (varied votes) | 6-8 | Mix of genres — pop, rock, lo-fi, electronic |
| In history (already played) | 3-4 | Populates the history page |
| Flagged/suspended | 1-2 | Demonstrates flagging system |

### Supporting Data

- Votes distributed realistically (some songs 5+, some 1-2)
- Point events for fake users (submit, vote received, play bonuses)
- 2-3 achievements unlocked for DJ Phoenix and Melody Queen
- Streak data (DJ Phoenix on 3-day streak)
- Entries in skips table
- `app_state` with now-playing song active

All YouTube URLs are real, publicly available, embeddable videos.

---

## Changes by Package

- **`@music-player/server`**: Demo middleware, demo DB connection manager, `/internal/demo/start` and `/stop` routes, `seedDemoDatabase()` function, Socket.IO room isolation
- **`@music-player/web`**: `/devtool` route page, `startDemo`/`stopDemo` server functions, demo mode banner component, sidebar nav link update
- **`@music-player/shared`**: New types/constants (demo user IDs, demo flag name)

---

## Acceptance Criteria

- [ ] `/devtool` page renders with explanation and "Launch Demo" button
- [ ] Clicking "Launch Demo" seeds a fresh `demo.db` and sets the session demo flag
- [ ] All existing pages (dashboard, voting, playlist, history, leaderboard, admin) work unmodified against demo data
- [ ] YouTube player embeds and plays real videos from demo data
- [ ] Write actions (add song, vote, flag) mutate only `demo.db`, not production
- [ ] Amber "Demo Mode" banner appears on all pages while in demo mode
- [ ] "Exit Demo" clears the flag and returns user to real data
- [ ] Socket.IO events from demo actions only reach demo-mode users
- [ ] Each "Launch Demo" click resets demo.db to a fresh seed state
- [ ] Demo dataset includes 6 users, 12-15 songs, votes, achievements, history, and streaks
- [ ] Sidebar shows "DevTool" navigation link for all authenticated users
