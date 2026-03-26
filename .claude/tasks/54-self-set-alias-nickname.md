# Task 54 — Self-Set Alias (Nickname)

**Phase:** 6 — Polish & UX
**Depends on:** 50 (feature request board), 51 (persistent muted songs)
**Branch:** `feature/self-set-alias-nickname`

---

## Goal

Allow each authenticated user to self-set an alias that appears as their visible `@name` across the app, while preserving Slack display name as fallback.

---

## Requirements (Client-confirmed)

1. Duplicate aliases are allowed.
2. User can clear alias and revert to Slack display name.
3. Validation should not be overly strict (trim + sensible length limits).
4. Jamming list must update name without socket reconnect that could disrupt audio.
5. Alias is the main display purpose; fallback to Slack display name is required.

---

## Functional Scope

- Add `users.alias_name` nullable column (migration).
- Add authenticated route to set/clear alias.
- Add user profile UI to edit alias.
- Use `COALESCE(alias_name, display_name)` in server queries that return user-facing names.
- Keep Slack OAuth sync for `display_name` unchanged.
- For Jamming list: refresh identity by emitting updated `listener:join` from client UI logic (no reconnect).

---

## Validation Rules

- Trim alias before save.
- Length range: 2–24 chars for non-empty alias.
- If trimmed alias is empty, treat as clear alias (`NULL`).
- Do not enforce aggressive character restrictions.

---

## Acceptance Criteria

- [ ] V12 migration adds `users.alias_name`.
- [ ] `POST /internal/profile/alias` updates alias for current session user.
- [ ] Clearing alias works and stores `NULL`.
- [ ] `/auth/me` returns effective alias-first display name.
- [ ] Queue, now-playing, leaderboard, admin panels, and other user-name surfaces show alias when present.
- [ ] Jamming list updates alias without socket reconnect/audio interruption.
- [ ] Duplicate alias values are accepted.
- [ ] Fallback to Slack `display_name` works when alias is empty/null.
- [ ] Typecheck, lint, and tests pass.

---

## Files (Expected)

- `packages/shared/src/constants.ts`
- `packages/shared/src/types.ts`
- `packages/server/src/lib/db-schema.ts`
- `packages/server/src/routes/internal/profile.ts` (new)
- `packages/server/src/routes/internal/index.ts`
- `packages/server/src/routes/internal/auth.ts`
- `packages/server/src/lib/middleware.ts`
- `packages/server/src/lib/io.ts`
- `packages/server/src/lib/broadcast.ts`
- `packages/server/src/routes/internal/playlist.ts`
- `packages/server/src/routes/internal/now-playing.ts`
- `packages/server/src/routes/internal/votes.ts`
- `packages/server/src/routes/internal/songs.ts`
- `packages/server/src/routes/internal/gamification.ts`
- `packages/server/src/routes/internal/admin-users.ts`
- `packages/server/src/routes/internal/admin-flagged.ts`
- `packages/server/src/routes/internal/admin-blacklist.ts`
- `packages/server/src/routes/internal/admin-playback.ts`
- `packages/server/src/lib/reset-scheduler.ts`
- `packages/web/src/lib/profile.ts` (new)
- `packages/web/src/routes/_app/profile.tsx` (new)
- `packages/web/src/components/Sidebar.tsx`
- `packages/web/src/hooks/useListeners.ts`
