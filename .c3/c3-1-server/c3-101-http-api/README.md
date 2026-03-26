# c3-101: HTTP API

> Part of [C3-1: API Server](../README.md)

## Overview

| Aspect | Value |
|--------|-------|
| **Framework** | Hono |
| **Code Location** | `packages/server/src/routes/` |
| **Entry Point** | `packages/server/src/index.ts` |

Central HTTP layer that exposes all server operations. Internal routes are localhost-only (web → server proxy), while public routes handle Slack webhooks and audio streaming.

## Component Diagram

```mermaid
flowchart TB
    WEB["C3-2: Web App"]
    SLACK["Slack Platform"]
    BROWSER["Browser"]

    subgraph c3_101["c3-101: HTTP API"]
        INTERNAL["Internal Routes\n(/internal/*)"]
        AUDIO_ROUTE["Audio Route\n(GET /audio/stream)"]
        SLACK_ROUTE["Slack Route\n(POST /slack/*)"]
        DEMO_ROUTE["Demo Route\n(/internal/demo/*)"]
    end

    WEB -->|"POST + X-Internal-Secret"| INTERNAL
    BROWSER -->|"HTTP chunked"| AUDIO_ROUTE
    SLACK -->|"Signed webhook"| SLACK_ROUTE

    INTERNAL --> c3_105["c3-105 Auth"]
    INTERNAL --> c3_107["c3-107 Queue Engine"]
    INTERNAL --> c3_106["c3-106 Gamification"]
    INTERNAL --> c3_104["c3-104 Audio Pipeline"]
```

## Route Groups

### Internal Routes (`/internal/*`)

All POST, authenticated via `X-Internal-Secret` header. 45+ endpoints organized by domain:

| Group | Endpoints | Purpose |
|-------|-----------|---------|
| `/internal/auth/*` | 4 | OAuth exchange, session validation, logout, dev-login |
| `/internal/songs/*` | 7 | Add, preview, search, flag, unflag, today-count, recent |
| `/internal/votes/*` | 3 | Toggle vote, songs today, my votes |
| `/internal/playlist/*` | 4 | Today queue, mark played, report unplayable, now playing |
| `/internal/dashboard/*` | 1 | Stats (songs, votes, users, streak) |
| `/internal/skips/*` | 2 | Use skip, check status |
| `/internal/achievements/*` | 2 | Check, user achievements |
| `/internal/leaderboard/*` | 2 | Rankings, achievement cards |
| `/internal/history/*` | 2 | Date list, date snapshot |
| `/internal/admin/users/*` | 2 | List users, set admin |
| `/internal/admin/blacklist/*` | 5 | Songs + genres blocking |
| `/internal/admin/flagged/*` | 4 | List, resolve, detail, bulk resolve |
| `/internal/admin/playlist/*` | 6 | Play, pause, resume, seek, stop, remove |
| `/internal/admin/songs/*` | 1 | Import playlist |
| `/internal/demo/*` | 2 | Start, stop demo mode |

### Audio Route (`GET /audio/stream`)

HTTP chunked Ogg Opus audio stream. CORS-enabled for browser clients. Registers client with audio-clients registry for chunk dispatch.

### Slack Route (`POST /slack/commands/add`)

Handles `/add` slash command with HMAC-SHA256 signature verification.

## Validation Pattern

```typescript
// Zod tuple-return helper
const [data, error] = await validate(schema, c);
if (error) return error; // 400 with { success: false, error }
```

## Response Envelope

All responses follow `{ success: boolean, error?: string, data?: T }` with appropriate HTTP status codes.

## Security

- Internal routes require `X-Internal-Secret` header (never exposed externally)
- Session token validated via `authMiddleware()`
- Admin routes additionally require `adminMiddleware()`
- Slack routes verify HMAC-SHA256 signature
- All SQL queries use parameterized prepared statements

## Dependencies

| Depends On | Purpose |
|------------|---------|
| c3-102 Database | Query data |
| c3-104 Audio Pipeline | Audio control (play/pause/seek/stop) |
| c3-105 Auth | Session and admin middleware |
| c3-106 Gamification | Points, achievements, leaderboard |
| c3-107 Queue Engine | Song submission, now-playing, reset |
