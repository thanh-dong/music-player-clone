# Feature Request Board — Fix Plan

**Bug description:**
1. UI is too small — the page needs larger sizing throughout
2. When a feature request is created, vote count starts at 0 instead of 1 (submitter should auto-vote)

---

## Root Causes

### Bug 1: UI too small
- `max-w-2xl` (672px) container — should be `max-w-4xl` or `max-w-3xl`
- Header uses `text-xl` — should be larger
- Request cards use `text-sm` for title and body — should be `text-base`
- Vote button is `h-8 w-8` — should be `h-10 w-10`
- Vote count uses `text-sm` — should be `text-base` or `text-lg`
- Padding on cards `p-4` — should be `p-5` or `p-6`
- Filter tabs are `text-sm` — acceptable, keep
- Submit button `px-3 py-1.5` — should be `px-4 py-2`

### Bug 2: Auto-vote on create
- The `/create` route in `packages/server/src/routes/internal/feature-requests.ts` inserts the feature request but does NOT insert a vote for the submitter
- The `getFeatureRequests` query counts votes from `feature_request_votes` table, so newly created requests show `vote_count = 0`
- Fix: after inserting the feature request, insert a vote row for the submitter

---

## Fix Tasks

### Task 1: Auto-vote on feature request creation (server)

**File:** `packages/server/src/routes/internal/feature-requests.ts`

After the INSERT into `feature_requests`, add an INSERT into `feature_request_votes` for the submitter:

```typescript
// After getting the row from INSERT RETURNING:
db.prepare(`INSERT INTO feature_request_votes (request_id, user_id) VALUES (?1, ?2)`)
  .run(row.id, user.slack_id);
```

Place this before the `broadcastFeatureRequestsUpdated(...)` call so the broadcast includes the vote.

**Expected result:** Newly created feature requests show `vote_count = 1` and `user_voted = true` for the submitter.

Note: The vote button already has `canVote = !request.is_own`, so the submitter won't be able to add another vote, and cannot unvote their own request (that's fine UX).

### Task 2: Scale up the UI (web)

**File:** `packages/web/src/routes/_app/feature-requests.tsx`

Changes:
1. Container: `max-w-2xl` → `max-w-4xl`
2. Header icon: `size={22}` → `size={26}`
3. Header title: `text-xl` → `text-2xl`
4. Submit button: `px-3 py-1.5 text-sm` → `px-4 py-2 text-base`
5. Card container: `p-4` → `p-5`
6. Card gap: `gap-4` → `gap-5`
7. Vote button: `h-8 w-8` → `h-10 w-10`
8. Vote chevron icons: `size={16}` → `size={20}`
9. Vote count: `text-sm` → `text-lg`
10. Card title: `text-sm font-semibold` → `text-base font-semibold`
11. Card description: `text-sm` → `text-sm` (keep, description body stays small is ok)
12. Edit/Delete icon buttons: `size={12}` → `size={14}`
13. Form padding: `p-4` → `p-5`
14. Form inputs: `py-2` stays, `text-sm` stays
15. List gap: `space-y-3` → `space-y-4`

---

## Verification Steps

1. Run `pnpm -r typecheck` — expect 0 errors
2. Run `pnpm -r lint` — expect 0 errors
3. Run `pnpm test:server` — all tests pass (auto-vote regression check)
4. Visual: Feature request cards are noticeably larger and more readable
5. Functional: After creating a new request, vote count shows 1
