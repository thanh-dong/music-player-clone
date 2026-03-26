# Self-Set Alias (Nickname) Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Allow logged-in users to set their own alias and show that alias everywhere user names appear, including Jamming list, with fallback to Slack display name.

**Architecture:** Add a nullable `alias_name` column on `users` via migration. Keep Slack `display_name` sync unchanged, and expose effective display name via `COALESCE(alias_name, display_name)` in server reads. Add a user profile alias endpoint + web profile UI. For Jamming list, avoid socket reconnect (which can disrupt playback); instead, refresh listener identity by re-emitting `listener:join` from client when alias changes.

**Tech Stack:** bun:sqlite + Hono (server), TanStack Start + React Query + Socket.IO client (web), shared constants/types, Zod.

---

### Task 1: Shared constants and contract for alias

**Files:**
- Modify: `packages/shared/src/constants.ts`
- Modify: `packages/shared/src/types.ts`

**Step 1: Add alias constants**

In `packages/shared/src/constants.ts`, add:

```ts
export const ALIAS_MIN_LENGTH = 2;
export const ALIAS_MAX_LENGTH = 24;
```

**Step 2: Add alias result type**

In `packages/shared/src/types.ts`, add:

```ts
export interface AliasUpdateResult {
  alias_name: string | null;
  display_name: string;
}
```

**Step 3: Type-check**

Run: `pnpm -r typecheck`

---

### Task 2: V12 migration for user alias

**Files:**
- Modify: `packages/server/src/lib/db-schema.ts`

**Step 1: Add migration schema**

```ts
const SCHEMA_V12 = `
  ALTER TABLE users ADD COLUMN alias_name TEXT;
`;
```

**Step 2: Add migration block in `runMigrations()`**

```ts
const v12 = db.prepare("SELECT version FROM _migrations WHERE version = 12").get();
if (!v12) {
  db.exec(SCHEMA_V12);
  db.prepare("INSERT INTO _migrations (version) VALUES (12)").run();
}
```

**Step 3: Verify migration**

Run: `pnpm --filter @music-player/server dev`

---

### Task 3: Server profile route to set/clear alias

**Files:**
- Create: `packages/server/src/routes/internal/profile.ts`
- Modify: `packages/server/src/routes/internal/index.ts`

**Step 1: Add schema + route**

Add route: `POST /internal/profile/alias` (auth required) with input:

```ts
{
  session_id: string;
  alias_name: string;
}
```

Validation rules:
- trim input
- min/max from shared constants
- relaxed policy: do not over-restrict characters

**Step 2: Add clear-alias support**

If alias is blank after trim, clear alias by writing `NULL`.

**Step 3: Save and return effective display name**

Update current user row only, then return:

```sql
SELECT alias_name, COALESCE(alias_name, display_name) AS display_name
FROM users
WHERE slack_id = ?
```

**Step 4: Mount route in internal index**

`app.route("/profile", profileRoutes);`

---

### Task 4: Make server reads alias-aware

**Files:**
- Modify: `packages/server/src/routes/internal/auth.ts`
- Modify: `packages/server/src/lib/middleware.ts`
- Modify: `packages/server/src/lib/io.ts`
- Modify: `packages/server/src/lib/broadcast.ts`
- Modify: `packages/server/src/routes/internal/playlist.ts`
- Modify: `packages/server/src/routes/internal/now-playing.ts`
- Modify: `packages/server/src/routes/internal/votes.ts`
- Modify: `packages/server/src/routes/internal/songs.ts`
- Modify: `packages/server/src/routes/internal/gamification.ts`
- Modify: `packages/server/src/routes/internal/admin-users.ts`
- Modify: `packages/server/src/routes/internal/admin-flagged.ts`
- Modify: `packages/server/src/routes/internal/admin-blacklist.ts`
- Modify: `packages/server/src/routes/internal/admin-playback.ts`
- Modify: `packages/server/src/lib/reset-scheduler.ts`

**Step 1: Replace name selects with fallback expression**

Where user-facing names are selected from DB, switch:

```sql
u.display_name
```

to:

```sql
COALESCE(u.alias_name, u.display_name)
```

Keep output field names unchanged (e.g. `display_name`, `added_by_name`) for compatibility.

**Step 2: Ensure auth/middleware use effective display name**

`/auth/me`, auth middleware, and socket authenticated user lookup should all return alias-first name.

**Step 3: Keep Slack sync behavior**

OAuth login continues updating `users.display_name`, but must not overwrite `alias_name`.

---

### Task 5: Web server function for alias update

**Files:**
- Create: `packages/web/src/lib/profile.ts`

**Step 1: Add `updateAlias` server function**

Pattern: same as other server functions using `forwardToServer`.

Input:

```ts
{ alias_name: string }
```

Returns:

```ts
AliasUpdateResult
```

**Step 2: Client-side validation**

Use shared min/max constants. Keep policy relaxed (no strict character whitelist).

---

### Task 6: Profile UI to edit alias

**Files:**
- Create: `packages/web/src/routes/_app/profile.tsx`
- Modify: `packages/web/src/components/Sidebar.tsx`

**Step 1: Add profile page form**

Page content:
- current display name preview
- alias input
- save button
- clear alias action (set empty value)

**Step 2: Add nav entry**

Add `Profile` item in sidebar for all authenticated users.

**Step 3: Invalidate relevant data on save**

After successful alias update, refresh query data that shows names:
- `playlist-today`
- `now-playing`
- `leaderboard`
- any profile/auth cache used in UI

---

### Task 7: Jamming list update without reconnect

**Files:**
- Modify: `packages/web/src/hooks/useListeners.ts`

**Step 1: Re-emit LISTENER_JOIN when joined user identity changes**

When stream is still playing and listener is already joined, if `user.display_name` changes, emit `listener:join` again with latest user data. Do not disconnect/reconnect socket.

**Step 2: Preserve existing debounce/leave behavior**

Keep current join/leave timing logic; only add identity refresh behavior.

---

### Task 8: Tests and validation

**Files:**
- Create/Modify tests as needed in:
  - `packages/server/src/routes/internal/*.test.ts`
  - `packages/web/src/**/*.test.tsx`

**Step 1: Add server tests**

Test:
- update alias success
- clear alias success
- empty/too-short/too-long validation
- auth required

**Step 2: Run full checks**

Run:
- `pnpm test:server`
- `pnpm -r typecheck`
- `pnpm lint`

**Step 3: Manual check**

1. Login
2. Set alias
3. Verify `@name` changes in queue/leaderboard/now-playing/admin
4. Start playing and verify Jamming list updates without cutting audio
5. Clear alias and verify fallback to Slack name

---

## Commit plan

1. `feat(shared): add alias constants and update result type`
2. `feat(server): add V12 users alias_name migration`
3. `feat(server): add profile alias update endpoint`
4. `feat(server): use alias fallback for user-facing name queries`
5. `feat(web): add profile alias server function and profile page`
6. `feat(web): refresh jamming listener identity on alias update`
7. `test: add coverage for alias update and fallback behavior`
