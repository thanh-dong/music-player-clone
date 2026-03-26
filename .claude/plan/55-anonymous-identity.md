# Anonymous Identity Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Let logged-in users go anonymous by combining a custom alias (typed or dice-rolled "Sleepy Raccoon 42") with a choice to keep their Slack avatar or replace it with a deterministic DiceBear-generated avatar.

**Architecture:** Add one boolean DB column `use_generated_avatar`. Extend the existing `/profile/alias` route to accept it. Add a `getAvatarUrl()` util in web that picks Slack vs DiceBear based on the flag. Apply that util everywhere avatars render (Jamming list, leaderboard, profile preview). The `ListenerInfo` type gets `use_generated_avatar` so the Jamming list stays real-time.

**Tech Stack:** `unique-names-generator` (npm, client-side only) for dice names, DiceBear API (`https://api.dicebear.com/9.x/fun-emoji/svg?seed=<name>`) for avatars, existing Hono/bun:sqlite/TanStack Query patterns.

---

### Task 1: Extend shared types and add constants

**Files:**
- Modify: `packages/shared/src/types.ts`
- Modify: `packages/shared/src/constants.ts`

**Step 1: Extend `AliasUpdateResult`**

In `packages/shared/src/types.ts`, find `AliasUpdateResult` and add the new field:

```typescript
export interface AliasUpdateResult {
  alias_name: string | null;
  display_name: string;
  use_generated_avatar: boolean;
}
```

**Step 2: Extend `AuthUser`**

Find `AuthUser` in the same file and add:

```typescript
export interface AuthUser {
  slack_id: string;
  display_name: string;
  avatar_url: string | null;
  email: string | null;
  is_admin: boolean;
  is_demo: boolean;
  use_generated_avatar: boolean;
}
```

**Step 3: Extend `ListenerInfo`**

Find `ListenerInfo` and add the optional field (optional so existing guest listeners still type-check):

```typescript
export interface ListenerInfo {
  slack_id: string;
  display_name: string;
  avatar_url: string | null;
  use_generated_avatar?: boolean;
}
```

**Step 4: Add DiceBear constant to `packages/shared/src/constants.ts`**

```typescript
export const DICEBEAR_BASE_URL = "https://api.dicebear.com/9.x/fun-emoji/svg";
```

**Step 5: Type-check**

```bash
pnpm -r typecheck
```

Expected: errors in server and web about missing `use_generated_avatar` — that's fine, we'll fix them in later tasks. If you see errors in shared itself, fix those first.

**Step 6: Commit**

```bash
git add packages/shared/src/types.ts packages/shared/src/constants.ts
git commit -m "feat(shared): add use_generated_avatar to AliasUpdateResult, AuthUser, ListenerInfo"
```

---

### Task 2: DB migration + middleware

**Files:**
- Modify: `packages/server/src/lib/db-schema.ts`
- Modify: `packages/server/src/lib/middleware.ts`

**Step 1: Add V13 migration in `db-schema.ts`**

Find the migrations array at the bottom of the file (it lists V1 through V12). Add V13:

```typescript
const SCHEMA_V13 = `
  ALTER TABLE users ADD COLUMN use_generated_avatar INTEGER NOT NULL DEFAULT 0;
`;
```

Then add it to the migrations array:
```typescript
{ version: 13, sql: SCHEMA_V13 },
```

**Step 2: Update `AuthenticatedUser` interface in `middleware.ts`**

```typescript
export interface AuthenticatedUser {
  slack_id: string;
  display_name: string;
  avatar_url: string | null;
  email: string | null;
  is_admin: boolean;
  use_generated_avatar: boolean;
}
```

**Step 3: Update the `authMiddleware` SQL query**

Find the `SELECT` in `authMiddleware` (around line 49). Add `u.use_generated_avatar`:

```sql
SELECT u.slack_id, COALESCE(u.alias_name, u.display_name) AS display_name,
       u.avatar_url, u.email, u.is_admin, u.use_generated_avatar
FROM sessions s
JOIN users u ON u.slack_id = s.user_id
WHERE s.id = ?1 AND s.expires_at > ?2
```

Update the row type assertion to include `use_generated_avatar: number` (SQLite stores booleans as 0/1), then map it:

```typescript
user.use_generated_avatar = row.use_generated_avatar === 1;
```

Or if the middleware builds the user object directly:
```typescript
use_generated_avatar: (row.use_generated_avatar as number) === 1,
```

**Step 4: Type-check**

```bash
pnpm --filter @music-player/server typecheck
```

Fix any type errors about `use_generated_avatar` missing from call sites.

**Step 5: Commit**

```bash
git add packages/server/src/lib/db-schema.ts packages/server/src/lib/middleware.ts
git commit -m "feat(server): migration V13 use_generated_avatar column, extend AuthenticatedUser"
```

---

### Task 3: Extend profile route + auth/me

**Files:**
- Modify: `packages/server/src/routes/internal/profile.ts`
- Modify: `packages/server/src/routes/internal/auth.ts`
- Modify: `packages/server/src/routes/internal/profile.test.ts`

**Step 1: Write failing tests for new profile route behaviour**

Open `packages/server/src/routes/internal/profile.test.ts`. Add tests:

```typescript
it("saves use_generated_avatar = true", async () => {
  const res = await post("/profile/alias", {
    session_id: sessionId,
    alias_name: "Sleepy Raccoon 42",
    use_generated_avatar: true,
  });
  expect(res.status).toBe(200);
  const body = await res.json() as { success: boolean; data: AliasUpdateResult };
  expect(body.data.use_generated_avatar).toBe(true);
});

it("saves use_generated_avatar = false", async () => {
  const res = await post("/profile/alias", {
    session_id: sessionId,
    alias_name: "Sleepy Raccoon 42",
    use_generated_avatar: false,
  });
  expect(res.status).toBe(200);
  const body = await res.json() as { success: boolean; data: AliasUpdateResult };
  expect(body.data.use_generated_avatar).toBe(false);
});

it("rejects missing use_generated_avatar", async () => {
  const res = await post("/profile/alias", {
    session_id: sessionId,
    alias_name: "Test",
    // use_generated_avatar omitted
  });
  expect(res.status).toBe(400);
});
```

**Step 2: Run tests to confirm they fail**

```bash
pnpm test:server
```

Expected: FAIL — `use_generated_avatar` not in schema yet.

**Step 3: Extend `updateAliasSchema` in `profile.ts`**

```typescript
const updateAliasSchema = z.object({
  session_id: z.string(),
  alias_name: z
    .string()
    .transform((value) => value.trim())
    .refine(
      (value) =>
        value.length === 0 ||
        (value.length >= ALIAS_MIN_LENGTH && value.length <= ALIAS_MAX_LENGTH),
      {
        message: `Alias must be ${ALIAS_MIN_LENGTH}-${ALIAS_MAX_LENGTH} characters or empty to clear`,
      },
    ),
  use_generated_avatar: z.boolean(),
});
```

**Step 4: Update the route handler to persist `use_generated_avatar`**

```typescript
app.post("/alias", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(updateAliasSchema, body, c);
  if (error) return error;

  const aliasName = data.alias_name === "" ? null : data.alias_name;

  db.prepare(
    "UPDATE users SET alias_name = ?1, use_generated_avatar = ?2 WHERE slack_id = ?3"
  ).run(aliasName, data.use_generated_avatar ? 1 : 0, user.slack_id);

  const row = db
    .prepare(
      `SELECT alias_name,
              COALESCE(alias_name, display_name) AS display_name,
              use_generated_avatar
       FROM users
       WHERE slack_id = ?1`,
    )
    .get(user.slack_id) as { alias_name: string | null; display_name: string; use_generated_avatar: number } | null;

  if (!row) {
    return c.json({ success: false, error: "User not found" }, 404);
  }

  const result: AliasUpdateResult = {
    alias_name: row.alias_name,
    display_name: row.display_name,
    use_generated_avatar: row.use_generated_avatar === 1,
  };

  updateListenerDisplayName(user.slack_id, row.display_name);

  return c.json({ success: true, data: result });
});
```

**Step 5: Update `/auth/me` in `auth.ts`**

Find the `/auth/me` SELECT query and add `u.use_generated_avatar`. Find where the response object is built and add:
```typescript
use_generated_avatar: (row.use_generated_avatar as number) === 1,
```

**Step 6: Run tests**

```bash
pnpm test:server
```

Expected: all profile tests pass.

**Step 7: Type-check + lint**

```bash
pnpm --filter @music-player/server typecheck && pnpm lint
```

**Step 8: Commit**

```bash
git add packages/server/src/routes/internal/profile.ts \
        packages/server/src/routes/internal/profile.test.ts \
        packages/server/src/routes/internal/auth.ts
git commit -m "feat(server): extend profile route and auth/me with use_generated_avatar"
```

---

### Task 4: Update listener-tracking for avatar preference

**Files:**
- Modify: `packages/server/src/lib/listener-tracking.ts`
- Modify: `packages/server/src/lib/io.ts`

**Step 1: Update `getAuthenticatedSocketUser` in `io.ts`**

Add `u.use_generated_avatar` to the SQL:

```sql
SELECT u.slack_id, COALESCE(u.alias_name, u.display_name) AS display_name,
       u.avatar_url, u.use_generated_avatar
FROM sessions s
JOIN users u ON u.slack_id = s.user_id
WHERE s.id = ?1 AND s.expires_at > ?2
```

Map it in the returned `ListenerInfo`:
```typescript
return {
  slack_id: row.slack_id,
  display_name: row.display_name,
  avatar_url: row.avatar_url,
  use_generated_avatar: (row.use_generated_avatar as number) === 1,
};
```

**Step 2: Update `updateListenerDisplayName` in `listener-tracking.ts`**

Rename to `updateListenerIdentity` and add `useGeneratedAvatar` param. Update all call sites (only `profile.ts` calls it):

```typescript
export function updateListenerIdentity(
  slackId: string,
  displayName: string,
  useGeneratedAvatar: boolean,
): boolean {
  const sockets = socketsBySlackId.get(slackId);
  if (!sockets || sockets.size === 0) return false;

  let updated = false;
  for (const socketId of sockets) {
    const current = listenersBySocket.get(socketId);
    if (!current) continue;
    const changed =
      current.display_name !== displayName ||
      current.use_generated_avatar !== useGeneratedAvatar;
    if (!changed) continue;
    listenersBySocket.set(socketId, {
      ...current,
      display_name: displayName,
      use_generated_avatar: useGeneratedAvatar,
    });
    updated = true;
  }

  if (updated) scheduleBroadcast();
  return updated;
}
```

**Step 3: Update `profile.ts` call site**

Replace `updateListenerDisplayName(...)` with:
```typescript
updateListenerIdentity(user.slack_id, row.display_name, result.use_generated_avatar);
```

Update the import.

**Step 4: Type-check**

```bash
pnpm --filter @music-player/server typecheck
```

**Step 5: Commit**

```bash
git add packages/server/src/lib/listener-tracking.ts \
        packages/server/src/lib/io.ts \
        packages/server/src/routes/internal/profile.ts
git commit -m "feat(server): propagate use_generated_avatar through listener tracking"
```

---

### Task 5: Web — `getAvatarUrl` util + install name generator

**Files:**
- Create: `packages/web/src/lib/avatar.ts`
- Modify: `packages/web/package.json` (add dependency)

**Step 1: Install `unique-names-generator`**

```bash
pnpm --filter @music-player/web add unique-names-generator
```

**Step 2: Create `packages/web/src/lib/avatar.ts`**

```typescript
import { DICEBEAR_BASE_URL } from "@music-player/shared";

export function getAvatarUrl(
  displayName: string,
  avatarUrl: string | null,
  useGeneratedAvatar: boolean,
): string | null {
  if (useGeneratedAvatar) {
    return `${DICEBEAR_BASE_URL}?seed=${encodeURIComponent(displayName)}`;
  }
  return avatarUrl;
}
```

**Step 3: Type-check**

```bash
pnpm --filter @music-player/web typecheck
```

**Step 4: Commit**

```bash
git add packages/web/src/lib/avatar.ts packages/web/package.json pnpm-lock.yaml
git commit -m "feat(web): add getAvatarUrl util and unique-names-generator dependency"
```

---

### Task 6: Update profile page — dice button + avatar toggle

**Files:**
- Modify: `packages/web/src/lib/profile.ts`
- Modify: `packages/web/src/routes/_app/profile.tsx`

**Step 1: Update `profile.ts` server function**

Extend `updateAliasInputSchema` and handler:

```typescript
import type { AliasUpdateResult } from "@music-player/shared";
import { ALIAS_MAX_LENGTH, ALIAS_MIN_LENGTH } from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

const updateAliasInputSchema = z.object({
  alias_name: z
    .string()
    .transform((value) => value.trim())
    .refine(
      (value) =>
        value.length === 0 ||
        (value.length >= ALIAS_MIN_LENGTH && value.length <= ALIAS_MAX_LENGTH),
      {
        message: `Alias must be ${ALIAS_MIN_LENGTH}-${ALIAS_MAX_LENGTH} characters or empty to clear`,
      },
    ),
  use_generated_avatar: z.boolean(),
});

export const updateAlias = createServerFn({ method: "POST" })
  .inputValidator(updateAliasInputSchema)
  .handler(async ({ data }): Promise<AliasUpdateResult> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");

    return forwardToServer<AliasUpdateResult>("/profile/alias", {
      session_id: sessionId,
      alias_name: data.alias_name,
      use_generated_avatar: data.use_generated_avatar,
    });
  });
```

**Step 2: Rewrite `profile.tsx`**

Key additions vs current file:
- Import `adjectives`, `animals`, `uniqueNamesGenerator` from `unique-names-generator`
- Import `getAvatarUrl` from `../../lib/avatar.js`
- `useGeneratedAvatar` state (boolean, initialized from `user?.use_generated_avatar ?? false`)
- Dice button next to alias input
- Avatar toggle section with two clickable cards (Slack vs Generated)
- Pass `use_generated_avatar` to `updateMutation`

```typescript
import { ALIAS_MAX_LENGTH, ALIAS_MIN_LENGTH } from "@music-player/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Dice6 } from "lucide-react";
import { adjectives, animals, uniqueNamesGenerator } from "unique-names-generator";
import type { FormEvent, ReactNode } from "react";
import { useEffect, useState } from "react";
import { PageWrapper } from "../../components/PageWrapper.js";
import { RouteErrorFallback } from "../../components/RouteErrorFallback.js";
import { getAvatarUrl } from "../../lib/avatar.js";
import { updateAlias } from "../../lib/profile.js";

export const Route = createFileRoute("/_app/profile")({
  errorComponent: RouteErrorFallback,
  component: ProfilePage,
});

function rollName(): string {
  const name = uniqueNamesGenerator({
    dictionaries: [adjectives, animals],
    separator: " ",
    style: "capital",
  });
  const num = Math.floor(Math.random() * 99) + 1;
  return `${name} ${num}`;
}

function ProfilePage(): ReactNode {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { user } = Route.useRouteContext();
  const [aliasInput, setAliasInput] = useState("");
  const [useGeneratedAvatar, setUseGeneratedAvatar] = useState(
    user?.use_generated_avatar ?? false,
  );
  const [message, setMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(null), 2500);
    return () => window.clearTimeout(timer);
  }, [message]);

  const updateMutation = useMutation({
    mutationFn: ({ alias_name, use_generated_avatar }: { alias_name: string; use_generated_avatar: boolean }) =>
      updateAlias({ data: { alias_name, use_generated_avatar } }),
    onSuccess: async (result) => {
      setErrorMessage(null);
      setAliasInput("");
      setMessage(
        result.alias_name
          ? `Saved as @${result.display_name}`
          : "Alias cleared",
      );
      await Promise.all([
        router.invalidate(),
        queryClient.invalidateQueries({ queryKey: ["playlist-today"] }),
        queryClient.invalidateQueries({ queryKey: ["now-playing"] }),
        queryClient.invalidateQueries({ queryKey: ["leaderboard-rankings"] }),
        queryClient.invalidateQueries({ queryKey: ["leaderboard-achievements"] }),
      ]);
    },
    onError: (error) => {
      setMessage(null);
      setErrorMessage(
        error instanceof Error ? error.message : "Failed to update alias",
      );
    },
  });

  function validateAlias(value: string): string | null {
    const trimmed = value.trim();
    if (trimmed.length === 0) return null;
    if (trimmed.length < ALIAS_MIN_LENGTH || trimmed.length > ALIAS_MAX_LENGTH) {
      return `Alias must be ${ALIAS_MIN_LENGTH}-${ALIAS_MAX_LENGTH} characters`;
    }
    return null;
  }

  async function handleSave(e: FormEvent): Promise<void> {
    e.preventDefault();
    const validation = validateAlias(aliasInput);
    if (validation) {
      setErrorMessage(validation);
      setMessage(null);
      return;
    }
    await updateMutation.mutateAsync({ alias_name: aliasInput, use_generated_avatar: useGeneratedAvatar });
  }

  async function handleClearAlias(): Promise<void> {
    setErrorMessage(null);
    setMessage(null);
    await updateMutation.mutateAsync({ alias_name: "", use_generated_avatar: false });
    setUseGeneratedAvatar(false);
  }

  // Preview name: what's typed (if valid), else current display_name
  const previewName = aliasInput.trim().length >= ALIAS_MIN_LENGTH
    ? aliasInput.trim()
    : (user?.display_name ?? "");

  const previewAvatarUrl = getAvatarUrl(
    previewName,
    user?.avatar_url ?? null,
    useGeneratedAvatar,
  );

  const slackAvatarUrl = user?.avatar_url ?? null;
  const generatedAvatarUrl = getAvatarUrl(previewName, null, true);

  return (
    <PageWrapper title="Profile" subtitle="Customize how your name appears across the app">
      <section className="mx-auto w-full max-w-xl rounded-xl bg-surface p-5 md:p-6">
        {/* Current display */}
        <div className="mb-5 flex items-center gap-3">
          {previewAvatarUrl ? (
            <img
              src={previewAvatarUrl}
              alt={previewName}
              className="h-12 w-12 rounded-full object-cover"
            />
          ) : (
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-elevated text-lg font-bold text-text-muted">
              {previewName.charAt(0).toUpperCase()}
            </div>
          )}
          <div>
            <p className="text-xs text-text-muted">Preview</p>
            <p className="text-lg font-semibold text-text-primary">@{previewName}</p>
          </div>
        </div>

        <form onSubmit={handleSave} className="flex flex-col gap-4">
          {/* Alias input + dice */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="alias-input" className="text-sm font-medium text-text-primary">
              Alias
            </label>
            <div className="flex gap-2">
              <input
                id="alias-input"
                type="text"
                value={aliasInput}
                onChange={(e) => setAliasInput(e.target.value)}
                maxLength={ALIAS_MAX_LENGTH}
                placeholder="Enter alias or leave empty to clear"
                className="min-w-0 flex-1 rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm text-text-primary placeholder-text-muted outline-none focus:border-green-accent"
              />
              <button
                type="button"
                onClick={() => setAliasInput(rollName())}
                title="Roll a random name"
                className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary"
              >
                <Dice6 size={16} />
              </button>
            </div>
            <p className="text-xs text-text-muted">
              {ALIAS_MIN_LENGTH}–{ALIAS_MAX_LENGTH} characters. Leave empty to clear.
            </p>
          </div>

          {/* Avatar toggle */}
          <div className="flex flex-col gap-1.5">
            <p className="text-sm font-medium text-text-primary">Avatar</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setUseGeneratedAvatar(false)}
                className={`flex flex-col items-center gap-2 rounded-lg border p-3 text-xs font-medium transition-colors ${
                  !useGeneratedAvatar
                    ? "border-green-accent bg-surface-elevated text-text-primary"
                    : "border-border bg-surface text-text-muted hover:bg-surface-elevated"
                }`}
              >
                {slackAvatarUrl ? (
                  <img src={slackAvatarUrl} alt="Slack avatar" className="h-10 w-10 rounded-full object-cover" />
                ) : (
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-surface-elevated text-base font-bold text-text-muted">
                    {previewName.charAt(0).toUpperCase()}
                  </div>
                )}
                Slack Avatar
              </button>
              <button
                type="button"
                onClick={() => setUseGeneratedAvatar(true)}
                className={`flex flex-col items-center gap-2 rounded-lg border p-3 text-xs font-medium transition-colors ${
                  useGeneratedAvatar
                    ? "border-green-accent bg-surface-elevated text-text-primary"
                    : "border-border bg-surface text-text-muted hover:bg-surface-elevated"
                }`}
              >
                <img src={generatedAvatarUrl} alt="Generated avatar" className="h-10 w-10 rounded-full" />
                Generated
              </button>
            </div>
          </div>

          {errorMessage && <p className="text-xs text-red-accent">{errorMessage}</p>}
          {message && <p className="text-xs text-green-accent">{message}</p>}

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={updateMutation.isPending}
              className="cursor-pointer rounded-lg bg-green-accent px-4 py-2 text-sm font-semibold text-page-bg transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {updateMutation.isPending ? "Saving..." : "Save"}
            </button>
            <button
              type="button"
              onClick={handleClearAlias}
              disabled={updateMutation.isPending}
              className="cursor-pointer rounded-lg bg-surface-elevated px-4 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40"
            >
              Clear Alias
            </button>
          </div>
        </form>
      </section>
    </PageWrapper>
  );
}
```

**Step 3: Type-check + lint**

```bash
pnpm --filter @music-player/web typecheck && pnpm lint
```

**Step 4: Commit**

```bash
git add packages/web/src/lib/profile.ts packages/web/src/routes/_app/profile.tsx
git commit -m "feat(web): profile page with dice name generator and avatar toggle"
```

---

### Task 7: Apply `getAvatarUrl` to Jamming list + leaderboard

**Files:**
- Modify: `packages/web/src/components/PageWrapper.tsx`
- Modify: `packages/web/src/routes/_app/leaderboard.tsx`

**Step 1: Update PageWrapper Jamming list**

Import `getAvatarUrl`:
```typescript
import { getAvatarUrl } from "../lib/avatar.js";
```

Find the listener avatar block (around line 141). Replace:
```tsx
{listener.avatar_url ? (
  <img src={listener.avatar_url} ... />
) : (
  <div>...</div>
)}
```

With:
```tsx
{(() => {
  const avatarSrc = getAvatarUrl(
    listener.display_name,
    listener.avatar_url,
    listener.use_generated_avatar ?? false,
  );
  return avatarSrc ? (
    <img src={avatarSrc} alt={listener.display_name} className="h-7 w-7 shrink-0 rounded-full object-cover" loading="lazy" />
  ) : (
    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-elevated text-xs-tight font-bold text-text-muted">
      {listener.display_name.charAt(0).toUpperCase()}
    </div>
  );
})()}
```

**Step 2: Update leaderboard**

Open `packages/web/src/routes/_app/leaderboard.tsx`. Find the avatar rendering (around line 155).

First check what type `entry` is — look for the interface or type returned by the leaderboard query. Add `use_generated_avatar: boolean` to it if missing.

Then check the server-side gamification route (`packages/server/src/routes/internal/gamification.ts`) and add `u.use_generated_avatar` to all leaderboard SELECT queries. Map `(row.use_generated_avatar as number) === 1` in the row results.

Then in leaderboard.tsx, import `getAvatarUrl` and replace raw `entry.avatar_url` checks with:
```tsx
{(() => {
  const avatarSrc = getAvatarUrl(
    entry.display_name,
    entry.avatar_url,
    entry.use_generated_avatar,
  );
  return avatarSrc ? (
    <img src={avatarSrc} alt={entry.display_name} className="..." />
  ) : (
    <div className="...">
      {entry.display_name.charAt(0).toUpperCase()}
    </div>
  );
})()}
```

**Step 3: Type-check + lint**

```bash
pnpm -r typecheck && pnpm lint
```

**Step 4: Commit**

```bash
git add packages/web/src/components/PageWrapper.tsx \
        packages/web/src/routes/_app/leaderboard.tsx \
        packages/server/src/routes/internal/gamification.ts
git commit -m "feat(web): apply getAvatarUrl to Jamming list and leaderboard"
```

---

### Task 8: Update AuthUser context flow

**Files:**
- Modify: `packages/web/src/routes/__root.tsx` (or wherever `getAuthUser` is defined)
- Modify: `packages/web/src/routes/radio.tsx` (user object passed to `useListeners`)

**Step 1: Find `getAuthUser` server function**

Search for where `/auth/me` response is mapped to `AuthUser`. Add `use_generated_avatar` to the mapping. It comes back from the server as a boolean (already mapped in Task 3).

**Step 2: Update radio.tsx `listenerUser`**

The `listenerUser` memo in `radio.tsx` builds a `ListenerInfo` from `user`. Add `use_generated_avatar`:

```typescript
const listenerUser = useMemo(
  () =>
    user
      ? {
          slack_id: user.slack_id,
          display_name: user.display_name,
          avatar_url: user.avatar_url,
          use_generated_avatar: user.use_generated_avatar,
        }
      : guestListener,
  [user, guestListener],
);
```

**Step 3: Type-check + lint**

```bash
pnpm -r typecheck && pnpm lint
```

**Step 4: Final commit**

```bash
git add packages/web/src/routes/__root.tsx packages/web/src/routes/radio.tsx
git commit -m "feat(web): propagate use_generated_avatar through AuthUser context and radio listener"
```

---

### Task 9: Final verification

**Step 1: Run all tests**

```bash
pnpm test
```

Expected: all pass.

**Step 2: Full type-check + lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: clean.

**Step 3: Manual smoke test checklist**

- [ ] Profile page: dice button rolls "Adjective Animal NN" name, fills input (editable)
- [ ] Avatar toggle: clicking "Generated" shows DiceBear preview, "Slack Avatar" shows real photo
- [ ] Preview avatar + name updates as you type in the alias input
- [ ] Save with alias + generated avatar → Jamming list shows DiceBear avatar in real-time
- [ ] Save with alias + Slack avatar → Jamming list still shows Slack photo
- [ ] Clear Alias → resets to real name + Slack avatar
- [ ] Leaderboard shows correct avatar per user preference
- [ ] `/radio` now-playing "Added by @name" updates in real-time on alias change
