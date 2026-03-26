# Feature Request Board — Vote Re-Vote Bug Fix Report

**Plan:** `.claude/plan/50-feature-request-board-fix-2.md`
**Branch:** `feat/feature-request-board`
**Date:** 2026-03-11

---

## Bug Description

After voting on a feature request, then unvoting, clicking Vote again had no visible effect. A page refresh was required to revote.

---

## Root Cause

`broadcastFeatureRequestsUpdated` emits to **all clients** a payload built with `getFeatureRequests(actorUserId)` — where `actorUserId` is only the user who triggered the action.

The client-side socket handler called `queryClient.setQueryData(["feature-requests"], updated)` to directly overwrite the cache with this broadcast data. This caused a **race condition** for the voting user themselves:

1. Vote → `onSuccess` calls `invalidateQueries` (re-fetch starts)
2. Unvote → `onSuccess` calls `invalidateQueries` again
3. Socket event from unvote arrives → `setQueryData` sets `user_voted: false`
4. Re-vote → `onSuccess` calls `invalidateQueries` (re-fetch starts)
5. Socket event from the **previous unvote** arrives late → `setQueryData` overwrites `user_voted: true` back to `false`

The socket event ordering is non-deterministic, so the stale unvote broadcast could arrive after the re-fetch response and silently corrupt the cached state.

---

## Fix

**File:** `packages/web/src/routes/_app/feature-requests.tsx`

Changed the socket event handler from directly setting query data to invalidating the query, forcing each client to re-fetch their own personalized data:

**Before:**
```ts
const handleFeatureRequestsUpdated = useCallback(
  (updated: FeatureRequest[]) => {
    queryClient.setQueryData(["feature-requests"], updated);
  },
  [queryClient],
);
```

**After:**
```ts
const handleFeatureRequestsUpdated = useCallback(() => {
  queryClient.invalidateQueries({ queryKey: ["feature-requests"] });
}, [queryClient]);
```

This ensures each client fetches data with their own `user_voted` and `is_own` values, and eliminates the race condition between stale socket events and fresh re-fetch responses.

Also removed the pre-existing unused `Lightbulb` and `X` imports that were flagged by lint.

---

## Files Modified

| File | Change |
|------|--------|
| `packages/web/src/routes/_app/feature-requests.tsx` | Socket handler: `setQueryData` → `invalidateQueries`; removed unused imports |

---

## Verification Results

- **Web typecheck:** Clean (0 errors)
- **Web lint:** Clean (0 errors, 0 warnings in modified file)
- **Server:** No changes required

---

## Remaining Issues

None. The pre-existing `SongActionMenu.tsx` lint warning is unrelated to this fix.
