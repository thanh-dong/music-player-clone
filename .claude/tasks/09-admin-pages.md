# Task 09 — Admin Pages

**Phase:** 1 — Core MVP
**Depends on:** 03 (admin-bootstrap), 07 (flagging), 08 (blacklist)
**Blocks:** —

---

## Goal

Build the two admin pages: `/admin/users` (user management + role toggle) and `/admin/blacklist` (covered in task 08 but integrated here). Also includes the flagged songs review queue.

---

## UI: Admin Layout

Admin pages share a layout with:
- Same sidebar as main app (Screen 6 design reference)
- "Admin" label in sidebar nav
- Sub-navigation: Users | Blacklist | Flagged Songs

---

## Page 1: `/admin/users`

### What it shows
- List of all users who have logged in
- Columns: avatar, display name, email, joined date, is_admin toggle, points
- Super admin (`ADMIN_SLACK_ID`) row: toggle disabled, shows "Super Admin" badge

### Actions
- Toggle admin: click switch → calls `setAdmin(slack_id, is_admin)`
- Search/filter by name (client-side)

### Server function: `listUsers()`
- Calls `/internal/admin/users/list`
- Returns all users sorted by `created_at` desc

### Server function: `setAdmin(slack_id, is_admin)`
- Calls `/internal/admin/users/set-admin`
- Invalidates user list cache

---

## Page 2: `/admin/blacklist`

Implemented in task 08. This task integrates it into the admin layout.

---

## Page 3: `/admin/flagged`

### What it shows
- List of suspended songs (status = 'suspended')
- Each row: thumbnail, title, added by, flag count, flag reasons summary, date added
- Actions: "Remove Permanently" | "Reinstate"

### Actions

**Remove Permanently:**
- Sets song `status = 'blacklisted'`
- Adds to `blacklisted_songs` table (so it's blocked in future too)
- Clears flags (optional — keep for audit trail, just mark reviewed)

**Reinstate:**
- Sets song `status = 'active'`
- Clears all flags for this song
- Song returns to today's queue

### Internal API

#### `POST /internal/admin/flagged/list`
- Returns songs with `status = 'suspended'`, including flag count and reasons
- Admin-gated

#### `POST /internal/admin/flagged/resolve`
- Input: `{ song_id: number, action: 'remove' | 'reinstate' }`
- `remove`: set status = 'blacklisted', add to blacklisted_songs
- `reinstate`: set status = 'active', delete all flags for this song
- Admin-gated

---

## Web Routes

```
/admin              → redirect to /admin/users
/admin/users        → user list + admin toggle
/admin/blacklist    → blacklist management (task 08)
/admin/flagged      → flagged songs review
```

All routes: admin guard in loader, redirect to `/` if not admin.

### Shared Admin Layout (`routes/admin/_layout.tsx`)
- Admin sub-navigation tabs: Users | Blacklist | Flagged
- Reuses main sidebar
- Shows "Admin Panel" header

---

## Acceptance Criteria

- [ ] `/admin/users` lists all users with admin toggle
- [ ] Toggling admin on a user promotes them (they can now access /admin)
- [ ] Super admin row shows disabled toggle and badge
- [ ] `/admin/flagged` shows all suspended songs
- [ ] "Reinstate" brings song back to active queue
- [ ] "Remove Permanently" blacklists song and prevents re-submission
- [ ] All admin pages redirect non-admins to `/`
- [ ] `pnpm -r typecheck` passes
