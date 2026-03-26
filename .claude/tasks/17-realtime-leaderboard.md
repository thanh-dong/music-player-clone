# Task 17 — Realtime Leaderboard Updates (Phase 2)

## Goal

Broadcast `leaderboard:updated` whenever points are awarded so the leaderboard reflects live changes without polling.

## Depends On

- `11-realtime-setup.md` — Socket.IO server and client hook must be in place
- `12-points-system.md` — points award logic must exist
- `14-leaderboard.md` — leaderboard query and UI must exist

## Scope

### 1. Server — emit after points award

In the points award service (from task 12), after writing points to the DB:
- Fetch the updated top 20 users for the leaderboard (daily, weekly, all-time as needed)
- Call `broadcastLeaderboardUpdated(entries: LeaderboardEntry[])` from `lib/broadcast.ts`

Add to `packages/server/src/lib/broadcast.ts`:
```ts
export const broadcastLeaderboardUpdated = (entries: LeaderboardEntry[]) =>
  io.emit(SocketEvent.LEADERBOARD_UPDATED, entries)
```

Points are awarded on:
- Song submitted (+5 pts)
- Vote received (+2 pts per vote)
- Song plays (+10 pts)

Each of these should trigger a broadcast after the DB write.

### 2. Client — consume `leaderboard:updated`

In `useRealtimeQueue` hook (or a separate `useRealtimeLeaderboard` hook):
- Subscribe to `SocketEvent.LEADERBOARD_UPDATED`
- Push into query cache: `queryClient.setQueryData(["leaderboard"], entries)`

Leaderboard query must use `staleTime: Infinity` (already set from task 11 convention).

## Acceptance Criteria

- [ ] Voting for a song updates the submitter's points on the leaderboard in all open tabs without refresh
- [ ] Submitting a song adds points to the submitter's leaderboard row in all open tabs
- [ ] `leaderboard:updated` payload contains at minimum: `userId`, `displayName`, `avatarUrl`, `points`, `rank`

## Notes

- Emit only the daily leaderboard on each update — weekly and all-time tabs can still use normal HTTP fetches since they change less frequently
- Do not re-fetch the full leaderboard from the DB on every vote — batch or debounce if votes come in rapid succession (e.g. 500ms debounce on the broadcast)
