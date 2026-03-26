# Task 39 — Integration & E2E Test Coverage

**Phase:** 5 — Testing Infrastructure
**Depends on:** —
**Branch:** `feat/testing-infrastructure`

---

## Goal

Add focused integration and e2e tests covering crucial user flows end-to-end, including both happy paths and edge cases. Server-side integration tests use the existing `app.fetch()` pattern with per-file DB isolation. Web-side tests verify the `forwardToServer()` proxy layer.

---

## Test Files

### Server Integration Tests

**1. `integration.full-user-journey.test.ts`**
- OAuth exchange → session creation
- Add song → points awarded (POINTS_SONG_SUBMITTED) + auto-vote
- Second user votes → vote count = 2, owner gets POINTS_VOTE_RECEIVED
- Third user adds competing song → playlist sorted by votes
- Top-voted song marked played → POINTS_SONG_PLAYED, votes cleared, played = 1
- Achievement check → achievements awarded
- Leaderboard reflects correct rankings

**2. `integration.concurrent-safety.test.ts`**
- Same user double-votes → only one vote recorded
- Same user double-flags → only one flag recorded
- Two users add same YouTube URL → second gets duplicate error
- Flag during active playback → suspension handled correctly
- Admin removes song while votes incoming → graceful handling

**3. `integration.daily-reset-boundary.test.ts`**
- Songs archived to history with vote snapshot
- Streaks incremented for active users, reset for inactive
- Queue clears after reset
- History endpoint returns archived songs correctly
- Daily song count resets (user can add again)

### Web Server Function Tests

**4. `internal-api.integration.test.ts`** (expand existing)
- Network failure handling (fetch throws)
- JSON parse failure handling
- Multiple concurrent requests
- Large payload handling

---

## Acceptance Criteria

- [ ] `integration.full-user-journey.test.ts` passes — covers signup through achievement
- [ ] `integration.concurrent-safety.test.ts` passes — validates race condition handling
- [ ] `integration.daily-reset-boundary.test.ts` passes — validates day boundary logic
- [ ] `internal-api.integration.test.ts` expanded with error edge cases
- [ ] All existing tests still pass (`pnpm test`)
