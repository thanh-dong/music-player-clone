# Task 50 — Feature Request Board

## Overview

Add a Feature Request Board screen where any authenticated user can submit new feature ideas and vote on ideas submitted by others. Gives the team a lightweight, in-product way to prioritize future development.

## User Stories

- As a user, I can navigate to a "Feature Requests" (Ideas) page from the sidebar
- As a user, I can submit a new feature request with a title and description
- As a user, I can upvote any feature request I didn't submit (one vote per user per request)
- As a user, I can edit or delete my own feature requests
- As a user, I can see all submitted requests sorted by vote count descending
- As a user, I can see who submitted each request and when
- As an admin, I can set the status of any request: Open → In Progress → Done → Declined
- All users can see the status badge on each request

## Approach

Dedicated tables + real-time Socket.IO updates (Approach C). Follows all existing project patterns.

---

## Implementation Plan

### 1. Database Migration (V9)

File: `packages/server/src/lib/db-schema.ts`

Add `SCHEMA_V9` migration with two new tables:

```sql
CREATE TABLE IF NOT EXISTS feature_requests (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  title        TEXT    NOT NULL,
  description  TEXT    NOT NULL,
  submitted_by TEXT    NOT NULL REFERENCES users(slack_id),
  status       TEXT    NOT NULL DEFAULT 'open',
  created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS feature_request_votes (
  request_id   INTEGER NOT NULL REFERENCES feature_requests(id) ON DELETE CASCADE,
  user_id      TEXT    NOT NULL REFERENCES users(slack_id),
  created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (request_id, user_id)
);
```

Bump `CURRENT_SCHEMA_VERSION` to 9.

### 2. Shared Types & Constants

File: `packages/shared/src/types.ts`

```typescript
export type FeatureRequestStatus = 'open' | 'in_progress' | 'done' | 'declined';

export interface FeatureRequest {
  id: number;
  title: string;
  description: string;
  submitted_by: string;       // slack_id
  submitter_name: string;     // display_name (joined)
  submitter_avatar: string;   // avatar_url (joined)
  status: FeatureRequestStatus;
  vote_count: number;
  user_voted: boolean;
  is_own: boolean;
  created_at: string;
  updated_at: string;
}
```

File: `packages/shared/src/constants.ts`

```typescript
export const FEATURE_REQUEST_TITLE_MAX = 100;
export const FEATURE_REQUEST_DESCRIPTION_MAX = 500;
```

File: `packages/shared/src/socket-events.ts` (or wherever SocketEvent enum lives)

```typescript
FEATURE_REQUESTS_UPDATED = 'feature_requests:updated'
```

### 3. Server Routes

File: `packages/server/src/routes/internal/feature-requests.ts`

All routes use `authMiddleware`. The `set-status` route additionally uses `adminMiddleware`.

| Method | Path | Auth | Body | Description |
|--------|------|------|------|-------------|
| POST | `/feature-requests/list` | user | `{ session_id }` | List all requests with vote counts, sorted by votes desc |
| POST | `/feature-requests/create` | user | `{ session_id, title, description }` | Create new request |
| POST | `/feature-requests/vote` | user | `{ session_id, request_id }` | Toggle vote (can't vote own) |
| POST | `/feature-requests/update` | user | `{ session_id, id, title, description }` | Edit own request (or admin) |
| POST | `/feature-requests/delete` | user | `{ session_id, id }` | Delete own request (or admin) |
| POST | `/feature-requests/set-status` | admin | `{ session_id, id, status }` | Update status |

All mutating routes broadcast `feature_requests:updated` via Socket.IO after DB write.

Mount in `packages/server/src/routes/internal/index.ts`:
```typescript
import { featureRequestsRoutes } from './feature-requests.js';
app.route('/feature-requests', featureRequestsRoutes);
```

### 4. Web Server Functions

File: `packages/web/src/lib/feature-requests.ts`

```typescript
export const listFeatureRequests = createServerFn({ method: 'POST' })
  .handler(async (): Promise<FeatureRequest[]> => { ... })

export const createFeatureRequest = createServerFn({ method: 'POST' })
  .inputValidator(z.object({ title: z.string(), description: z.string() }))
  .handler(...)

export const toggleFeatureRequestVote = createServerFn({ method: 'POST' })
  .inputValidator(z.object({ request_id: z.number() }))
  .handler(...)

export const updateFeatureRequest = createServerFn({ method: 'POST' })
  .inputValidator(z.object({ id: z.number(), title: z.string(), description: z.string() }))
  .handler(...)

export const deleteFeatureRequest = createServerFn({ method: 'POST' })
  .inputValidator(z.object({ id: z.number() }))
  .handler(...)

export const setFeatureRequestStatus = createServerFn({ method: 'POST' })
  .inputValidator(z.object({ id: z.number(), status: z.enum(['open','in_progress','done','declined']) }))
  .handler(...)
```

### 5. Web Route / Page

File: `packages/web/src/routes/_app/feature-requests.tsx`

- TanStack Router file-based route → URL `/feature-requests`
- Query key: `["feature-requests"]`
- `staleTime: 60_000` (consistent with other queries)
- Listen to `feature_requests:updated` Socket.IO event → `queryClient.invalidateQueries({ queryKey: ['feature-requests'] })`

#### Page layout:

```
┌─────────────────────────────────────────┐
│  💡 Feature Requests                    │
│  [+ Submit an idea]  ← collapsible form │
├─────────────────────────────────────────┤
│  [Filter tabs: All | Open | In Progress | Done | Declined]
├─────────────────────────────────────────┤
│  ┌──────────────────────────────────┐   │
│  │ [▲ 12]  Title of request        │   │
│  │         Description text...     │   │
│  │  Avatar Name · 2 days ago  [🏷 Open] │
│  │  [Edit] [Delete]  ← own posts only   │
│  │  Admin: [Status dropdown]            │
│  └──────────────────────────────────┘   │
│  ...more cards...                        │
└─────────────────────────────────────────┘
```

Status badge colors:
- `open` → blue
- `in_progress` → yellow/amber
- `done` → green
- `declined` → gray/red

### 6. Sidebar

File: `packages/web/src/components/Sidebar.tsx`

Add to `NAV_ITEMS`:
```typescript
{ icon: Lightbulb, label: 'Ideas', to: '/feature-requests' }
```
Import `Lightbulb` from `lucide-react`.

---

## Files to Create

- `packages/server/src/routes/internal/feature-requests.ts`
- `packages/web/src/routes/_app/feature-requests.tsx`
- `packages/web/src/lib/feature-requests.ts`

## Files to Modify

- `packages/server/src/lib/db-schema.ts` — add V9 migration
- `packages/server/src/routes/internal/index.ts` — mount feature-requests routes
- `packages/shared/src/types.ts` — add FeatureRequest, FeatureRequestStatus
- `packages/shared/src/constants.ts` — add FEATURE_REQUEST_TITLE_MAX, FEATURE_REQUEST_DESCRIPTION_MAX
- `packages/shared/src/socket-events.ts` (or equivalent) — add FEATURE_REQUESTS_UPDATED event
- `packages/web/src/components/Sidebar.tsx` — add Ideas nav item

## Acceptance Criteria

- [ ] Any logged-in user can submit a feature request with title + description
- [ ] List is sorted by vote count descending, then created_at descending
- [ ] User can upvote any request they didn't submit (toggle; one vote per user per request)
- [ ] User cannot vote on their own request (button disabled/hidden)
- [ ] User can edit/delete their own requests
- [ ] Admin can delete any request and set status (open/in_progress/done/declined)
- [ ] Status badge is visible to all users
- [ ] Filter tabs work (All, Open, In Progress, Done, Declined)
- [ ] Real-time updates via Socket.IO — list refreshes across all clients on any mutation
- [ ] Sidebar "Ideas" link navigates to the page
- [ ] Validation: title max 100 chars, description max 500 chars
- [ ] All SQL uses parameterized prepared statements
- [ ] No `any` types; explicit return types on all exported functions
- [ ] `.js` extensions on all relative imports

## Notes

- Demo mode: feature requests should be readable in demo sessions but mutations should be blocked (check `user.is_demo` in middleware, same pattern as song submission)
- The `feature_requests:updated` event should broadcast the full updated list (consistent with `queue:updated` pattern)
- Sort position: primary sort by `vote_count DESC`, secondary by `created_at DESC`
