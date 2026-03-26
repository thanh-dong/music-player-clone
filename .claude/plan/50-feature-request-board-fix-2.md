# Feature Request Board — Vote Re-Vote Bug Fix Plan

**Bug:** Vote → unvote → re-vote does nothing; page refresh required to revote.

---

## Root Cause

`broadcastFeatureRequestsUpdated` broadcasts to **all connected clients** a payload built with `getFeatureRequests(userId)` — where `userId` is the **current actor** (the user who just voted/unvoted).

`user_voted` and `is_own` in the broadcast payload are computed from the actor's perspective and are **wrong for every other connected client**. Worse, they also cause a race condition for the actor themselves:

1. User A votes → `onSuccess` calls `invalidateQueries` (triggers refetch)
2. User A unvotes → `onSuccess` calls `invalidateQueries` again
3. Socket event from unvote arrives and calls `setQueryData(["feature-requests"], updated)` — overwriting the cache with `user_voted: false`
4. User A tries to vote again → `voteMutation` fires, `onSuccess` calls `invalidateQueries`
5. Socket event from this new vote arrives and calls `setQueryData` with the fresh data from server — BUT the order between socket event and the re-fetch response is non-deterministic
6. If the socket event from step 3 (unvote) arrives late (after the re-fetch), it overwrites `user_voted: true` back to `false`

The core issue: `queryClient.setQueryData` in the socket handler races with `queryClient.invalidateQueries` in `onSuccess`. The socket event's stale data can overwrite the fresh re-fetch result.

---

## Fix

The socket broadcast should be a **notification signal only** — not carry per-user personalized data directly into the cache. The client should respond to the socket event by invalidating the query (triggering a re-fetch with the correct user context), not by directly overwriting the cache with another user's perspective.

---

## Fix Tasks

### Task 1: Fix the client-side socket handler

**File:** `packages/web/src/routes/_app/feature-requests.tsx`

**Change:** In `FeatureRequestsPage`, the `handleFeatureRequestsUpdated` callback currently calls `queryClient.setQueryData(["feature-requests"], updated)`. Change it to call `queryClient.invalidateQueries({ queryKey: ["feature-requests"] })` instead. Remove the `updated: FeatureRequest[]` parameter since it will no longer be used.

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

**Why:** Each client re-fetches its own personalized data (with correct `user_voted` and `is_own`), instead of blindly accepting the actor's perspective from the broadcast. This also eliminates the race condition between the socket event and the `onSuccess` invalidation.

**Expected result:** After vote → unvote → re-vote, the UI correctly reflects the user's own vote state at all times, with no stale data overwriting.

---

## Verification Steps

1. Vote on a request → UI shows voted state (filled icon), count increases
2. Unvote → UI shows unvoted state, count decreases
3. Re-vote → UI shows voted state again, count increases — **without page refresh**
4. Run `pnpm -r typecheck` — no errors
5. Run `pnpm -r lint` — no errors
