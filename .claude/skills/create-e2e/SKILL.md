---
name: create-e2e
description: Generate Playwright e2e .spec.ts test files from the project's test case CSV. Reads tests/test-cases.csv (or a given path) and writes runnable tests to e2e/.
argument-hint: "[path-to-csv-or-feature-name]"
---

## Purpose

Convert structured test cases from `tests/test-cases.csv` into runnable Playwright TypeScript spec files in the `e2e/` directory.

## Project Context

- Base URL: `https://127.0.0.1:3000` (configured in `playwright.config.ts`)
- HTTPS errors are already ignored globally via `ignoreHTTPSErrors: true`
- Dev login (no Slack required): `GET /auth/dev-login`
- Test output dir: `.playwright-mcp/test-results`
- Tests live in `e2e/` with filename pattern `{feature}.spec.ts`

## Constraints

> **IMPORTANT:** Only write files inside the `e2e/` directory. Never create, edit, or delete files anywhere else in the codebase — not in `src/`, `packages/`, `tests/`, or any other location. All output is strictly limited to `e2e/*.spec.ts`.

## Steps

1. **Identify source** — if `$ARGUMENTS` is a CSV path use it; if it is a feature name (e.g. `voting`) filter the CSV for that section; otherwise read `tests/test-cases.csv`
2. **Read the CSV** — parse `ID, Title, Pre-Conditions, Description, Steps, Expected Result` columns; skip `Fixture`, `TESTCASE`, section header, and `-----` rows
3. **Group by feature** — use the section header rows (e.g. `AUTHENTICATION`, `SONG SUBMISSION`) to determine which spec file each test belongs to; map to kebab-case filenames (e.g. `auth.spec.ts`, `song-submission.spec.ts`)
4. **Generate spec files** — for each feature group write `e2e/{feature}.spec.ts`:
   - One `test()` per CSV row, named after the `Title` column
   - Translate `Steps` (pipe-separated) into sequential Playwright actions
   - Translate `Pre-Conditions` into `test.beforeEach` or inline setup as appropriate
   - Translate `Expected Result` into `expect()` assertions
   - Use `test.describe('INVALID', ...)` and `test.describe('VALID', ...)` blocks to mirror the CSV grouping
   - Apply auth setup via `/auth/dev-login` for any test that requires a logged-in user
   - Use `waitForTimeout(600)` after YouTube URL input (500ms debounce + buffer)
   - Use `{ timeout: 5000 }` on assertions for real-time Socket.IO updates
5. **Write files** — save each spec file to `e2e/` only; do not overwrite existing files unless the feature name matches exactly and the user confirmed; never touch files outside `e2e/`
6. **Report** — print: feature sections found, spec files written, total `test()` blocks generated

## File Naming Map

| CSV Section | Spec File |
|---|---|
| AUTHENTICATION | auth.spec.ts |
| SONG SUBMISSION | song-submission.spec.ts |
| VOTING | voting.spec.ts |
| NOW PLAYING & AUDIO STREAMING | audio.spec.ts |
| FLAGGING SONGS | flagging.spec.ts |
| LUCKY SKIP | skip.spec.ts |
| GAMIFICATION | gamification.spec.ts |
| LEADERBOARD | leaderboard.spec.ts |
| HISTORY | history.spec.ts |
| ADMIN: USER MANAGEMENT | admin-users.spec.ts |
| ADMIN: BLACKLIST MANAGEMENT | admin-blacklist.spec.ts |
| ADMIN: FLAGGED SONGS | admin-flagged.spec.ts |
| ADMIN: AUDIO BROADCAST CONTROLS | admin-audio.spec.ts |
| SLACK INTEGRATION | slack.spec.ts |
| LISTENERS | listeners.spec.ts |
| ADMIN: SETTINGS | admin-settings.spec.ts |
| DAILY RESET | daily-reset.spec.ts |
| DEMO MODE | demo-mode.spec.ts |

## Spec File Template

```typescript
import { test, expect } from '@playwright/test';

// Helper: log in via dev-login (no Slack required)
async function devLogin(page) {
  await page.goto('/auth/dev-login');
  await page.waitForURL('/');
}

test.describe('{FEATURE TITLE}', () => {
  test.describe('INVALID', () => {
    test('{TC-ID}: {Title}', async ({ page }) => {
      // Pre-conditions setup
      // Steps
      // Assertions
    });
  });

  test.describe('VALID', () => {
    test('{TC-ID}: {Title}', async ({ page }) => {
      // Pre-conditions setup
      // Steps
      // Assertions
    });
  });
});
```

## Arguments

`$ARGUMENTS` — optional. Accepts:
- A path to a CSV file: `/create-e2e tests/my-cases.csv`
- A feature name to generate a single spec: `/create-e2e voting`
- Nothing — processes all sections from `tests/test-cases.csv`
