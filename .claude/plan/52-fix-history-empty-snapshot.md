# Fix History Empty Snapshot on Daily Reset — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Fix the daily reset so history archives yesterday's songs (not today's empty queue), and the Slack recap + streak calculations also reference the correct day.

**Architecture:** Add a `yesterdayHCM()` helper to `time.ts` that returns the previous day in HCM timezone. In `runDailyReset()`, use `yesterdayHCM()` for backward-looking operations (archive, summary, streaks) and keep `todayHCM()` for forward-looking operations (queue reset broadcast, clearing sort positions, now-playing reset).

**Tech Stack:** Bun runtime, bun:test, bun:sqlite, TypeScript (ESM)

---

### Task 1: Add `yesterdayHCM()` to `time.ts`

**Files:**
- Modify: `packages/server/src/lib/time.ts`
- Modify: `packages/server/src/lib/time.test.ts`

**Step 1: Write the failing test**

Add tests for `yesterdayHCM` in the existing test file at `packages/server/src/lib/time.test.ts`:

```typescript
// Add to existing imports at line 2:
import { isoWeekHCM, todayHCM, yesterdayHCM } from "./time.js";

// Add new describe block after the isoWeekHCM tests (after line 29):
describe("yesterdayHCM", () => {
  it("returns a YYYY-MM-DD string", () => {
    const result = yesterdayHCM();
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("returns a valid date", () => {
    const result = yesterdayHCM();
    const parsed = new Date(result);
    expect(Number.isNaN(parsed.getTime())).toBe(false);
  });

  it("returns a date exactly 1 day before todayHCM()", () => {
    const today = new Date(`${todayHCM()}T00:00:00Z`);
    const yesterday = new Date(`${yesterdayHCM()}T00:00:00Z`);
    const diffMs = today.getTime() - yesterday.getTime();
    expect(diffMs).toBe(86_400_000); // exactly 24 hours
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm test:server -- packages/server/src/lib/time.test.ts`
Expected: FAIL — `yesterdayHCM` is not exported from `./time.js`

**Step 3: Implement `yesterdayHCM()`**

Add the function at the bottom of `packages/server/src/lib/time.ts` (after the `isoWeekHCM` function):

```typescript
export function yesterdayHCM(): string {
  const now = new Date();
  // Get today's date in HCM timezone, then subtract one day
  const todayStr = now.toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
  const d = new Date(`${todayStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
```

**Why this approach:** We first get today in HCM timezone (same logic as `todayHCM()`), then subtract one UTC day. This handles midnight edge cases correctly because the subtraction happens after timezone conversion.

**Step 4: Run test to verify it passes**

Run: `pnpm test:server -- packages/server/src/lib/time.test.ts`
Expected: PASS — all 5 tests (2 todayHCM + 2 isoWeekHCM + 3 yesterdayHCM)

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 6: Commit**

```bash
git add packages/server/src/lib/time.ts packages/server/src/lib/time.test.ts
git commit -m "feat(server): add yesterdayHCM() helper to time utilities"
```

---

### Task 2: Fix `runDailyReset()` to use yesterday's date

**Files:**
- Modify: `packages/server/src/lib/reset-scheduler.ts` (lines 1–6, 156–193)

**Step 1: Update the import**

At line 6 of `packages/server/src/lib/reset-scheduler.ts`, add `yesterdayHCM` to the import:

```typescript
// Before:
import { todayHCM } from "./time.js";

// After:
import { todayHCM, yesterdayHCM } from "./time.js";
```

**Step 2: Fix `runDailyReset()` to use two dates**

Replace the `runDailyReset` function body (lines 156–213). The key change: introduce `yesterday` for backward-looking operations and keep `today` for forward-looking ones.

```typescript
function runDailyReset(): void {
  const yesterday = yesterdayHCM();
  const today = todayHCM();

  // 1. Post daily summary for the day that just ended
  const summary = buildDailySummary(yesterday);
  if (summary) {
    void postToMusic(summary);
  }

  // 2. Archive yesterday's songs
  const rows = db
    .prepare(
      `SELECT s.id, s.youtube_id, s.title, s.thumbnail_url,
              u.display_name AS added_by_name,
              COUNT(v.user_id) AS vote_count,
              s.created_at
       FROM songs s
       LEFT JOIN votes v ON v.song_id = s.id
       JOIN users u ON u.slack_id = s.added_by
       WHERE s.date = ?1 AND s.status = 'active'
       GROUP BY s.id
       ORDER BY vote_count DESC, s.played ASC, s.created_at ASC`,
    )
    .all(yesterday) as SnapshotRow[];

  db.prepare("INSERT OR REPLACE INTO history (date, snapshot) VALUES (?1, ?2)").run(
    yesterday,
    JSON.stringify(rows),
  );

  // 2b. Clear manual queue order for yesterday's songs
  db.prepare("UPDATE songs SET sort_position = NULL WHERE date = ?1").run(yesterday);

  console.log(`[Reset] Archived ${rows.length} songs for ${yesterday}`);
  broadcastQueueReset(today);

  // 3. Update streaks for yesterday and check achievements
  updateStreaks(yesterday);

  checkAchievements("daily_reset");

  // Weekly reset runs on Monday (ISO weekday 1)
  const nowHCM = new Date().toLocaleDateString("en-US", {
    timeZone: HCM_TIMEZONE,
    weekday: "short",
  });
  if (nowHCM === "Mon") {
    checkAchievements("weekly_reset");
  }

  // 4. Post reset announcement AFTER archive
  void postToMusic(
    "🌅 Good morning! Today's playlist has been reset.\nAdd your songs for today with /add [youtube-url] 🎵",
  );

  // 5. Clear now_playing_id state
  setAppState("now_playing_id", "");
}
```

**Key changes (line-by-line):**

| Line | Before | After | Why |
|------|--------|-------|-----|
| 157 | `const today = todayHCM()` | `const yesterday = yesterdayHCM()` + `const today = todayHCM()` | Need both dates |
| 160 | `buildDailySummary(today)` | `buildDailySummary(yesterday)` | Recap is for the day that ended |
| 179 | `.all(today)` | `.all(yesterday)` | Songs belong to yesterday |
| 181-182 | `today, JSON.stringify(rows)` | `yesterday, JSON.stringify(rows)` | Archive under yesterday's date |
| 187 | `.run(today)` (sort_position) | `.run(yesterday)` | Clear yesterday's sort order |
| 189 | `songs for ${today}` | `songs for ${yesterday}` | Correct log message |
| 190 | `broadcastQueueReset(today)` | `broadcastQueueReset(today)` | **Unchanged** — broadcast tells clients the new day |
| 193 | `updateStreaks(today)` | `updateStreaks(yesterday)` | Streaks are for the day that ended |

**Step 3: Run all server tests**

Run: `pnpm test:server`
Expected: All tests PASS (time tests + streak tests)

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 5: Commit**

```bash
git add packages/server/src/lib/reset-scheduler.ts
git commit -m "fix(server): use yesterdayHCM() in daily reset for archive, summary, and streaks"
```

---

### Task 3: Verify the full fix

**Step 1: Run all tests across the monorepo**

Run: `pnpm test`
Expected: All tests pass across server, web, and shared packages.

**Step 2: Type-check all packages**

Run: `pnpm -r typecheck`
Expected: No type errors.

**Step 3: Lint all packages**

Run: `pnpm lint`
Expected: No lint errors.

**Step 4: Manual sanity check (read the diff)**

Run: `git diff HEAD~2 -- packages/server/src/lib/time.ts packages/server/src/lib/reset-scheduler.ts`

Verify:
- `yesterdayHCM()` is a clean 5-line function
- `runDailyReset()` uses `yesterday` for archive/summary/streaks and `today` for broadcast/announcement
- No other functions were accidentally changed
- `.js` extensions on imports
- Explicit return type on `yesterdayHCM()`

---

## Summary of Changes

| File | Change |
|------|--------|
| `packages/server/src/lib/time.ts` | Add `yesterdayHCM(): string` export |
| `packages/server/src/lib/time.test.ts` | Add 3 tests for `yesterdayHCM` |
| `packages/server/src/lib/reset-scheduler.ts` | Import `yesterdayHCM`, use it for archive/summary/streaks in `runDailyReset()` |

**Total:** 3 files changed, ~20 lines added, ~8 lines modified. Two commits.
