# Task 70 — Feature Flags Admin Panel

## Goal

Add a feature flag system that lets admins toggle user-facing features on/off at runtime. Implement it for the **Lucky Skip** feature as the first flag.

When a flag is disabled, the corresponding UI element is completely hidden from users.

## Chosen Approach: Separate `feature_flags` DB Table (Approach C)

A dedicated `feature_flags` table with rich metadata (key, enabled, label, description) stored directly in SQLite. Flags are seeded at migration time and are never destroyed, only toggled. New flags require only: a new seed row + a client-side conditional.

## Database

### Migration V17

```sql
CREATE TABLE IF NOT EXISTS feature_flags (
  key         TEXT    PRIMARY KEY,
  enabled     INTEGER NOT NULL DEFAULT 1,
  label       TEXT    NOT NULL,
  description TEXT    NOT NULL
);

INSERT OR IGNORE INTO feature_flags (key, enabled, label, description)
VALUES ('lucky_skip', 1, 'Lucky Skip', 'Allow users to skip the current song once per week');
```

## Shared Types

File: `packages/shared/src/types.ts`

Add:

```ts
export interface FeatureFlag {
  key: string;
  enabled: boolean;
  label: string;
  description: string;
}

export type FeatureFlagKey = "lucky_skip"; // union-extended as flags are added
```

## Server

### New route file: `packages/server/src/routes/internal/admin-feature-flags.ts`

Sub-app mounted at `/admin/feature-flags` (protected by `authMiddleware + adminMiddleware` like all `/admin/*` routes).

Routes:

- `POST /admin/feature-flags/list` — return all rows as `FeatureFlag[]`
- `POST /admin/feature-flags/toggle` — body: `{ key: string, enabled: boolean }` → update row, return updated `FeatureFlag`

### New helper: `packages/server/src/lib/feature-flags.ts`

```ts
export function isFeatureEnabled(key: string): boolean
```

Queries the `feature_flags` table. Returns `true` if row doesn't exist (safe default = enabled).

### Skip status endpoint update: `packages/server/src/routes/internal/skips.ts`

`POST /skips/status` — include `feature_enabled: boolean` in the response so the client knows whether to show the button at all.

```ts
// response shape
{ used: boolean, iso_week: string, skip_song_id?: number, feature_enabled: boolean }
```

### Mount in `packages/server/src/routes/internal/index.ts`

```ts
import { adminFeatureFlagsRoutes } from "./admin-feature-flags.js";
// ...
app.route("/admin/feature-flags", adminFeatureFlagsRoutes);
```

## Shared Types — SkipStatus update

File: `packages/shared/src/types.ts`

Update `SkipStatus` to include the flag:

```ts
export interface SkipStatus {
  used: boolean;
  iso_week: string;
  skip_song_id?: number;
  feature_enabled: boolean; // add this
}
```

## Web

### New server function lib: `packages/web/src/lib/feature-flags.ts`

```ts
export const fetchFeatureFlags = createServerFn().handler(...)  // GET all flags
export const toggleFeatureFlag = createServerFn({ method: "POST" })
  .inputValidator(z.object({ key: z.string(), enabled: z.boolean() }))
  .handler(...)
```

### New admin route: `packages/web/src/routes/_app/admin/features.tsx`

- New TanStack file-based route `/admin/features`
- Uses `useSuspenseQuery` to load all feature flags
- Renders one card per flag: toggle switch, label, description
- Mutation via `toggleFeatureFlag` + `queryClient.invalidateQueries`
- Standard `beforeLoad: requireAdmin` guard

### AdminNav update: `packages/web/src/components/AdminNav.tsx`

Add link to `/admin/features` with a `ToggleLeft` (or `Sliders`) lucide icon.

### LuckySkipButton hide logic

`fetchSkipStatus` already returns `SkipStatus`. The `feature_enabled` field is now part of it.

In the component that renders `LuckySkipButton` (the NowPlaying/queue detail panel), add:

```tsx
if (!skipStatus.feature_enabled) return null;
```

No changes needed to `LuckySkipButton` itself — the parent simply doesn't render it.

## Files to Create

| File | Purpose |
|------|---------|
| `packages/server/src/lib/feature-flags.ts` | `isFeatureEnabled()` helper |
| `packages/server/src/routes/internal/admin-feature-flags.ts` | Admin CRUD routes |
| `packages/web/src/lib/feature-flags.ts` | Server functions for web |
| `packages/web/src/routes/_app/admin/features.tsx` | Admin Features page |

## Files to Modify

| File | Change |
|------|--------|
| `packages/server/src/lib/db-schema.ts` | Add SCHEMA_V17 + migration block |
| `packages/server/src/routes/internal/index.ts` | Mount admin-feature-flags routes |
| `packages/server/src/routes/internal/skips.ts` | Include `feature_enabled` in status response |
| `packages/shared/src/types.ts` | Add `FeatureFlag`, `FeatureFlagKey`; update `SkipStatus` |
| `packages/web/src/components/AdminNav.tsx` | Add Features tab |
| `packages/web/src/lib/skips.ts` | (No change needed — type update flows automatically) |
| Component rendering `LuckySkipButton` | Add `feature_enabled` guard |

## Success Criteria

- [ ] `/admin/features` page lists all feature flags with toggle switches
- [ ] Toggling "Lucky Skip" off hides the LuckySkipButton for all users
- [ ] Toggling back on makes it reappear
- [ ] Toggle state persists across server restarts
- [ ] Admin API routes are protected (non-admins get 403)
- [ ] TypeScript compiles clean, linter passes
