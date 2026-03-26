# Task 38 — Comprehensive Socket.IO Coverage

**Phase:** 5 — Polish & Reliability
**Depends on:** 11 (realtime-setup), 17 (realtime-leaderboard), 20 (realtime-nowplaying)
**Branch:** `feat/38-socket-comprehensive-coverage`

---

## Goal

Fill all gaps in Socket.IO event coverage so every database mutation that changes visible state triggers a real-time push to connected clients. Add three new named events (`flagged:updated`, `blacklist:updated`, `users:updated`), wire missing server-side broadcasts to existing mutations, fix client-side invalidation gaps in `useRealtimeQueue`, and relax polling intervals now that socket coverage is complete.

---

## Section 1 — New Socket Events

Add to `SocketEvent` in `packages/shared/src/types.ts`:

| Event constant | Wire value | Purpose |
|---|---|---|
| `FLAGGED_UPDATED` | `"flagged:updated"` | Any flagged-song resolution (remove or reinstate, single or bulk), or unflag |
| `BLACKLIST_UPDATED` | `"blacklist:updated"` | Any blacklist or blocked-genre add/remove |
| `USERS_UPDATED` | `"users:updated"` | Admin role granted or revoked |

---

## Section 2 — Missing Server Broadcasts

Add broadcast calls in `packages/server/src/lib/broadcast.ts` (new helpers) and wire them into the relevant route handlers:

| Route / file | Add broadcast(s) | Notes |
|---|---|---|
| `/admin/flagged/resolve` (remove action) | `broadcastFlagged(io)` + `broadcastQueue(io)` | Song status changed → queue must update |
| `/admin/flagged/resolve` (reinstate action) | `broadcastFlagged(io)` + `broadcastQueue(io)` | Reinstated song reappears in queue |
| `/admin/flagged/bulk-resolve` (remove) | `broadcastFlagged(io)` + `broadcastQueue(io)` | Bulk — same as above |
| `/admin/flagged/bulk-resolve` (reinstate) | `broadcastFlagged(io)` + `broadcastQueue(io)` | Bulk — same as above |
| `/songs/unflag` | `broadcastFlagged(io)` | Affects flagged list viewed by admin |
| `/admin/blacklist/songs/add` | `broadcastBlacklist(io)` | Already emits `queue:updated` + `song:removed`; add blacklist broadcast |
| `/admin/blacklist/songs/remove` | `broadcastBlacklist(io)` + `broadcastQueue(io)` | Unblocked song reappears in queue |
| `/admin/blacklist/genres/set` (block) | `broadcastBlacklist(io)` | Already emits `queue:updated` + `song:removed` |
| `/admin/blacklist/genres/set` (unblock) | `broadcastBlacklist(io)` + `broadcastQueue(io)` | Unblocked songs reappear; currently no broadcast at all |
| `/admin/users/set-admin` | `broadcastUsers(io)` | Admin role change |

New broadcast helpers to add in `broadcast.ts`:
- `broadcastFlagged(io)` — emits `flagged:updated` (no payload, invalidate-only)
- `broadcastBlacklist(io)` — emits `blacklist:updated` (no payload, invalidate-only)
- `broadcastUsers(io)` — emits `users:updated` (no payload, invalidate-only)

All three are demo-aware (emit to `"demo"` room or global, same pattern as existing helpers).

---

## Section 3 — Client Invalidation Fixes

In `packages/web/src/hooks/useRealtimeQueue.ts`:

| Fix | Detail |
|---|---|
| Wire `flagged:updated` | `invalidateQueries(["admin-flagged-songs"])` |
| Wire `blacklist:updated` | `invalidateQueries(["blacklisted-songs"])` + `invalidateQueries(["blocked-genres"])` |
| Wire `users:updated` | `invalidateQueries(["admin-users"])` |
| Fix `nowplaying:changed` non-null | Currently only `setQueryData` when null; add `invalidateQueries(["now-playing"])` for non-null payload too |
| `queue:updated` → invalidate `dashboard-stats` | Stats include song/vote counts — add `invalidateQueries(["dashboard-stats"])` |
| `leaderboard:updated` → invalidate achievements | Add `invalidateQueries(["leaderboard-achievements"])` alongside existing rankings invalidation |
| `song:added` → invalidate today-count | Add `invalidateQueries(["songs", "today-count"])` |

---

## Section 4 — Polling Relaxation

In query loader/options where `staleTime` and `refetchInterval` are configured:

| Query key | Current interval | New interval |
|---|---|---|
| `["dashboard-stats"]` | 30s refetchInterval | 60s |
| `["now-playing"]` | 30s refetchInterval | 60s |
| `["playlist-today"]` | 30s refetchInterval | 60s |

---

## Acceptance Criteria

- [ ] `SocketEvent` in shared types includes `FLAGGED_UPDATED`, `BLACKLIST_UPDATED`, `USERS_UPDATED`
- [ ] `broadcast.ts` has `broadcastFlagged`, `broadcastBlacklist`, `broadcastUsers` helpers — all demo-aware
- [ ] `/admin/flagged/resolve` (both actions) emits `flagged:updated` + `queue:updated`
- [ ] `/admin/flagged/bulk-resolve` (both actions) emits `flagged:updated` + `queue:updated`
- [ ] `/songs/unflag` emits `flagged:updated`
- [ ] `/admin/blacklist/songs/add` emits `blacklist:updated` (in addition to existing `song:removed` + `queue:updated`)
- [ ] `/admin/blacklist/songs/remove` emits `blacklist:updated` + `queue:updated`
- [ ] `/admin/blacklist/genres/set` (block) emits `blacklist:updated` (in addition to existing broadcasts)
- [ ] `/admin/blacklist/genres/set` (unblock) emits `blacklist:updated` + `queue:updated`
- [ ] `/admin/users/set-admin` emits `users:updated`
- [ ] `useRealtimeQueue` handles `flagged:updated`, `blacklist:updated`, `users:updated`
- [ ] `nowplaying:changed` with non-null payload also calls `invalidateQueries(["now-playing"])`
- [ ] `queue:updated` invalidates `["dashboard-stats"]`
- [ ] `leaderboard:updated` invalidates `["leaderboard-achievements"]`
- [ ] `song:added` invalidates `["songs", "today-count"]`
- [ ] `["dashboard-stats"]`, `["now-playing"]`, `["playlist-today"]` polling intervals relaxed to 60s
- [ ] `pnpm -r typecheck` passes with no errors
- [ ] `pnpm -r lint` passes with no errors
