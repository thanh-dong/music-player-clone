# Task 02 — Slack OAuth Login + Session

**Phase:** 1 — Core MVP
**Depends on:** 01 (db-schema)
**Blocks:** All user-facing features

---

## Goal

Implement Slack OAuth so any Silentium employee can sign in. Create a session cookie on success. Protect all app routes behind auth middleware.

---

## Environment Variables (add to .env.example)

```
SLACK_CLIENT_ID=
SLACK_CLIENT_SECRET=
SLACK_REDIRECT_URI=http://localhost:3000/auth/callback
SESSION_SECRET=                        # random 32+ char string for signing cookies
```

---

## Slack App Setup (documented, not code)

1. Go to https://api.slack.com/apps → Create New App
2. OAuth & Permissions → Redirect URLs: add `http://localhost:3000/auth/callback`
3. Bot Token Scopes: `users:read`, `users:read.email`
4. User Token Scopes: `identity.basic`, `identity.email`, `identity.avatar`
5. Copy Client ID + Client Secret to `.env`

---

## Server Routes (packages/server/src/routes/auth.ts)

### `GET /auth/slack`
- Redirect to Slack OAuth URL:
  ```
  https://slack.com/oauth/v2/authorize
    ?client_id={SLACK_CLIENT_ID}
    &scope=identity.basic,identity.email,identity.avatar
    &redirect_uri={SLACK_REDIRECT_URI}
    &state={random_csrf_token}   ← store in a short-lived cookie
  ```

### `GET /auth/callback`
- Validate `state` param matches cookie (CSRF check)
- Exchange `code` for access token via Slack API
- Fetch user identity: `GET https://slack.com/api/users.identity`
- Upsert user in `users` table (insert or update display_name/avatar on conflict)
- If `slack_id === ADMIN_SLACK_ID` env var → set `is_admin = 1`
- Create session: insert into `sessions` table, generate UUID session ID
- Set cookie: `session_id=<uuid>; HttpOnly; Secure; SameSite=Lax; Max-Age=28800` (8h)
- Redirect to `/`

### `POST /auth/logout`
- Delete session from DB
- Clear cookie
- Redirect to `/login`

---

## Web Routes (packages/web/src/routes/)

### `/login` route (`routes/login.tsx`)
- Public page (no auth required)
- Shows "Sign in with Slack" button
- Button links to `http://localhost:3001/auth/slack`

### Auth middleware (`lib/auth.ts`)
- Server function that reads `session_id` cookie
- Looks up session in DB via `forwardToServer('/internal/auth/me')`
- Returns user object or null
- Used in every protected route loader

### Root layout (`routes/__root.tsx`)
- Add session check in loader
- Redirect unauthenticated users to `/login`

---

## Internal API Route (packages/server/src/routes/internal.ts)

### `POST /internal/auth/me`
- Input: `{ session_id: string }`
- Validates session not expired
- Returns user row or 401

---

## Session Renewal

- On any authenticated request, if session expires in < 1h, extend by 8h
- Update `expires_at` in sessions table

---

## Acceptance Criteria

- [ ] Unauthenticated visit to `/` redirects to `/login`
- [ ] "Sign in with Slack" initiates OAuth flow
- [ ] After OAuth, user is created/updated in DB and redirected to `/`
- [ ] `ADMIN_SLACK_ID` user gets `is_admin = 1` on login
- [ ] Logout clears session and redirects to `/login`
- [ ] Session cookie is httpOnly and expires after 8h
- [ ] `pnpm -r typecheck` passes
