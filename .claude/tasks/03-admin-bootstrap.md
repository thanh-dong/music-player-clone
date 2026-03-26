# Task 03 — Admin Role System + Bootstrap

**Phase:** 1 — Core MVP
**Depends on:** 01 (db-schema), 02 (slack-oauth)
**Blocks:** 08 (blacklist), 09 (admin-pages)

---

## Goal

Implement the admin role system. The first admin is seeded via `ADMIN_SLACK_ID` env var. Admins can grant/revoke admin status for other users via the `/admin/users` page.

---

## Environment Variables (add to .env.example)

```
ADMIN_SLACK_ID=U0123456789    # Slack user ID of the super admin
```

---

## Rules

- `ADMIN_SLACK_ID` user is **always** admin — the DB `is_admin` field is ignored for this user; server always treats them as admin
- All other admins: `is_admin = 1` in `users` table
- Admin status can be toggled by any existing admin via UI
- The `ADMIN_SLACK_ID` user cannot be demoted via the UI (server rejects the request)

---

## Server Implementation

### Middleware: `adminMiddleware` (packages/server/src/lib/middleware.ts)

```typescript
// Pseudocode
export function adminMiddleware(c, next) {
  const user = c.get('user')            // set by auth middleware
  if (!user) return c.json({ error: 'Unauthorized' }, 401)
  const isSuperAdmin = user.slack_id === process.env.ADMIN_SLACK_ID
  if (!isSuperAdmin && !user.is_admin) return c.json({ error: 'Forbidden' }, 403)
  return next()
}
```

### Internal API Routes (packages/server/src/routes/internal.ts)

#### `POST /internal/admin/users/list`
- Returns all users with `slack_id`, `display_name`, `avatar_url`, `email`, `is_admin`
- Admin-gated

#### `POST /internal/admin/users/set-admin`
- Input: `{ target_slack_id: string, is_admin: boolean }`
- Rejects if `target_slack_id === ADMIN_SLACK_ID` (super admin protection)
- Updates `is_admin` in users table
- Admin-gated

---

## Web Implementation

### Admin guard (`lib/requireAdmin.ts`)
- Server function: checks current user `is_admin` (or matches `ADMIN_SLACK_ID`)
- Returns user or throws redirect to `/` if not admin

### Route: `/admin` (`routes/admin/index.tsx`)
- Redirects to `/admin/users`
- Protected by admin guard in loader

---

## Acceptance Criteria

- [ ] `ADMIN_SLACK_ID` user is treated as admin even if DB `is_admin = 0`
- [ ] Non-admin visiting `/admin/*` is redirected to `/`
- [ ] Admin can promote another user to admin
- [ ] Admin can demote another admin (except `ADMIN_SLACK_ID` user)
- [ ] Attempt to demote `ADMIN_SLACK_ID` returns 403
- [ ] `pnpm -r typecheck` passes
