---
name: writing-plans
description: Use when you have a spec or requirements for a multi-step task, before touching code
---

# Writing Plans

## Overview

Write comprehensive implementation plans assuming the engineer has zero context for our codebase and questionable taste. Document everything they need to know: which files to touch for each task, code, testing, docs they might need to check, how to test it. Give them the whole plan as bite-sized tasks. DRY. YAGNI. TDD. Frequent commits.

Assume they are a skilled developer, but know almost nothing about our toolset or problem domain. Assume they don't know good test design very well.

**Announce at start:** "I'm using the writing-plans skill to create the implementation plan."

**Context:** This should be run in a dedicated worktree (created by brainstorming skill).

**Save plans to:** `.claude/plan/<filename>.md`
- If a task file was provided (arg2), use its **same base filename** (e.g., task `.claude/tasks/04-add-song.md` → plan `.claude/plan/04-add-song.md`)
- If no task file was provided, use `YYYY-MM-DD-<feature-name>.md`

## Project Context

This is a **TypeScript monorepo** (pnpm workspaces):
- `packages/server` — Hono + Bun runtime, bun:sqlite, port 3001
- `packages/web` — TanStack Start (React 19, Vite), TanStack Query, Tailwind v4, port 3000
- `packages/shared` — Types and constants only, zero runtime deps

**Key constraints:**
- All writes proxy from web → server via `forwardToServer()` (never direct DB from web)
- Internal routes (`/internal/*`) are localhost-only
- Zod schemas defined at module scope, reused across route + server function
- Parameterized prepared statements only (no SQL interpolation)
- ESM throughout — `.js` extensions on all relative imports

**Code standards:** Before writing any code, load `music-player-standards` skill.

**Test commands:**
```bash
bun test packages/server/src                    # Run server tests
pnpm -r typecheck                               # Type-check all packages
pnpm lint                                       # Lint all packages (Biome)
pnpm lint:fix                                   # Auto-fix lint issues
```

## Priority Rule #1: Error Handling and Retries

**BEFORE retrying any failed command:**

1. **Investigate Root Cause First**
   - Read the error message completely
   - Check what the command was trying to do
   - Identify WHY it failed (not just THAT it failed)

2. **DON'T Retry Immediately**
   - Immediate retry without understanding = waste of time
   - Same error will likely occur again
   - Fix the root cause, then retry

3. **Retry Limit with Human Escalation**
   - Maximum 5 retry attempts
   - After 5 failed retries: MUST ask user before continuing
   - Explain: what failed, what you tried, what you suspect

<Good>
```
Plan file write failed: Permission denied

Investigation:
- Checked directory permissions
- Root cause: .claude/plan/ directory doesn't exist

Fix: Create directory first, then write plan file
```
</Good>

<Bad>
```
File write failed
Retrying... failed
Retrying... failed
```
</Bad>

## Bite-Sized Task Granularity

**Each step is one action (2-5 minutes):**
- "Write the failing test" - step
- "Run it to make sure it fails" - step
- "Implement the minimal code to make the test pass" - step
- "Run the tests and make sure they pass" - step
- "Commit" - step

## Plan Document Header

**Every plan MUST start with this header:**

```markdown
# [Feature Name] Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** [One sentence describing what this builds]

**Architecture:** [2-3 sentences about approach]

**Tech Stack:** [Key technologies/libraries used]

---
```

## Task Structure

````markdown
### Task N: [Component Name]

**Files:**
- Create: `packages/server/src/routes/tracks.ts`
- Modify: `packages/server/src/index.ts:12-15`
- Test: `packages/server/src/routes/tracks.test.ts`

**Step 1: Write the failing test**

```typescript
import { describe, it, expect } from "bun:test";
import { app } from "../index.js";

describe("POST /internal/tracks", () => {
  it("creates a track and returns it", async () => {
    const res = await app.request("/internal/tracks", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Internal-Secret": "test-secret",
      },
      body: JSON.stringify({ title: "Test Track", artist: "Artist", url: "https://example.com/track.mp3", duration: 180 }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.title).toBe("Test Track");
  });
});
```

**Step 2: Run test to verify it fails**

Run: `bun test packages/server/src/routes/tracks.test.ts`
Expected: FAIL with "Cannot find module" or route 404

**Step 3: Write minimal implementation**

```typescript
// packages/server/src/routes/tracks.ts
import { Hono } from "hono";
import type { Track } from "@music-player/shared";
import { validate } from "../lib/validate.js";
import { db } from "../lib/db.js";
import { z } from "zod";

const addTrackSchema = z.object({
  title: z.string(),
  artist: z.string(),
  url: z.string().url(),
  duration: z.number().positive(),
});

const app = new Hono();

app.post("/tracks", async (c) => {
  const [data, err] = await validate(addTrackSchema, c);
  if (!data) return err;
  const stmt = db.prepare(
    "INSERT INTO tracks (id, title, artist, duration, url) VALUES (?, ?, ?, ?, ?) RETURNING *"
  );
  const track = stmt.get(crypto.randomUUID(), data.title, data.artist, data.duration, data.url) as Track;
  return c.json({ success: true, data: track });
});

export { app as tracksRoutes };
```

**Step 4: Run test to verify it passes**

Run: `bun test packages/server/src/routes/tracks.test.ts`
Expected: PASS

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 6: Commit**

```bash
git add packages/server/src/routes/tracks.ts packages/server/src/routes/tracks.test.ts
git commit -m "feat: add POST /internal/tracks route"
```
````

## Remember
- Exact file paths always (relative to monorepo root)
- Complete TypeScript code in plan (not "add validation")
- Exact commands with expected output
- `.js` extensions on all relative imports
- Reference `music-player-standards` skill before any code sections
- DRY, YAGNI, TDD, frequent commits
- All magic numbers → `packages/shared/src/constants.ts`
- All new server routes → Hono sub-app mounted on main app

## Execution Handoff

After saving the plan, offer execution choice:

**"Plan complete and saved to `.claude/plan/<filename>.md`. Two execution options:**

**1. Subagent-Driven (this session)** - I dispatch fresh subagent per task, review between tasks, fast iteration

**2. Parallel Session (separate)** - Open new session with executing-plans, batch execution with checkpoints

**Which approach?"**

**If Subagent-Driven chosen:**
- **REQUIRED SUB-SKILL:** Use subagent-driven-development
- Stay in this session
- Fresh subagent per task + code review

**If Parallel Session chosen:**
- Guide them to open new session in worktree
- **REQUIRED SUB-SKILL:** New session uses executing-plans
