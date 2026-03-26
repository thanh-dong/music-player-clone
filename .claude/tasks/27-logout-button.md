# Task 27 — Logout Button

**Phase:** 2 — Auth & Navigation
**Depends on:** 02 (slack-oauth)
**Blocks:** —

---

## Goal

Add a logout button pinned to the bottom of the Sidebar component. Clicking it calls the existing `logoutUser()` server function and redirects to `/login`. No new server routes or files are needed — the `POST /internal/auth/logout` endpoint and `logoutUser()` function already exist.

---

## UI: Sidebar — bottom logout affordance

The `<aside>` in `Sidebar.tsx` gains a bottom-pinned button using `mt-auto`. The button is styled with the same `navItemBase` class and `inactive` variant styles as the existing nav items for visual consistency.

- Icon: `LogOut` from lucide-react
- Label: "Logout"
- On click: call `logoutUser()`, then navigate to `/login`
- Error handling: navigate to `/login` regardless of whether `logoutUser()` throws (session is likely gone; server `beforeLoad` auth check will redirect if needed)

---

## Acceptance Criteria

- [ ] A "Logout" button appears at the bottom of the sidebar on all `/_app` routes
- [ ] Button is visually consistent with other nav items (same icon size, spacing, hover style)
- [ ] Clicking the button calls `logoutUser()` and redirects to `/login`
- [ ] If `logoutUser()` throws, the user is still redirected to `/login`
- [ ] No TypeScript errors (`pnpm -r typecheck` passes)
- [ ] No lint errors (`pnpm lint` passes)
