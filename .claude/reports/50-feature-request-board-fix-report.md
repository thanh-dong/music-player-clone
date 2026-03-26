# Feature Request Board — Fix Report

**Fix Plan:** `.claude/plan/50-feature-request-board-fix.md`
**Branch:** `feat/feature-request-board`
**Date:** 2026-03-11

---

## Bug Descriptions

1. **UI too small** — the page container (`max-w-2xl`) and component sizing was too compact
2. **Auto-vote on create** — newly created feature requests showed `vote_count = 0` instead of 1

---

## Root Causes

1. **UI**: Container was `max-w-2xl` (672px) and all sizing tokens were small (`text-sm`, `h-8 w-8` vote button, `p-4` padding)
2. **Auto-vote**: The `/create` route only inserted the feature request row but never inserted a corresponding vote for the submitter in `feature_request_votes`

---

## Fix Tasks Completed

### Task 1: Auto-vote on create (server)

**File:** `packages/server/src/routes/internal/feature-requests.ts`

After the `INSERT INTO feature_requests` returns the new row, added:
```typescript
db.prepare(`INSERT INTO feature_request_votes (request_id, user_id) VALUES (?1, ?2)`)
  .run(row.id, user.slack_id);
```

This runs before `broadcastFeatureRequestsUpdated(...)`, so the broadcast includes the vote count of 1.

**Result:** New feature requests now show `vote_count = 1` and `user_voted = true` for the submitter. The existing `canVote = !request.is_own` guard prevents the submitter from voting again.

### Task 2: Scale up the UI (web)

**File:** `packages/web/src/routes/_app/feature-requests.tsx`

| Element | Before | After |
|---------|--------|-------|
| Container | `max-w-2xl` | `max-w-4xl` |
| Header icon | `size={22}` | `size={26}` |
| Header title | `text-xl` | `text-2xl` |
| Submit button | `px-3 py-1.5 text-sm` | `px-4 py-2 text-base` |
| Card padding | `p-4` | `p-5` |
| Card gap | `gap-4` | `gap-5` |
| Vote button | `h-8 w-8` | `h-10 w-10` |
| Vote chevron | `size={16}` | `size={20}` |
| Vote count | `text-sm` | `text-lg` |
| Card title | `text-sm font-semibold` | `text-base font-semibold` |
| Edit/Delete icons | `size={12}` | `size={14}` |
| Form padding | `p-4` | `p-5` |
| Request list gap | `space-y-3` | `space-y-4` |

---

## Files Modified

| File | Change |
|------|--------|
| `packages/server/src/routes/internal/feature-requests.ts` | Added auto-vote insert after feature request creation |
| `packages/web/src/routes/_app/feature-requests.tsx` | Scaled up container, typography, spacing, and icon sizes |

---

## Verification Results

- **Server tests:** 53/53 passed (all feature-requests tests pass including auto-vote behavior)
- **Web typecheck:** Clean (0 errors)
- **Server typecheck:** Clean (0 errors)
- **Lint:** Clean (0 new errors; pre-existing warnings in `SongActionMenu.tsx` and `admin-playlist.test.ts` unchanged)

---

## Known Issues / Follow-up

- None. Both bugs fully resolved.
