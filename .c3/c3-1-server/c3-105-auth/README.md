# c3-105: Auth & Sessions

> Part of [C3-1: API Server](../README.md)

## Overview

| Aspect | Value |
|--------|-------|
| **Auth Method** | Slack OAuth 2.0 |
| **Session Duration** | 8 hours |
| **Code Location** | `packages/server/src/lib/middleware.ts`, `config.ts` |

Session-based authentication using Slack OAuth. Middleware validates session tokens on every request, attaches the authenticated user to context, and routes demo sessions to the demo database.

## Component Diagram

```mermaid
flowchart TB
    subgraph c3_105["c3-105: Auth & Sessions"]
        AUTH_MW["authMiddleware()"]
        ADMIN_MW["adminMiddleware()"]
        CONFIG["Config\n(env vars)"]
    end

    REQUEST["Incoming Request"]
    REQUEST -->|"session_token in body"| AUTH_MW
    AUTH_MW -->|"Lookup session"| c3_102["c3-102 Database"]
    AUTH_MW -->|"Demo session?"| DEMO_DB["Demo DB\n(AsyncLocalStorage)"]
    AUTH_MW -->|"Set c.var.user"| HANDLER["Route Handler"]
    HANDLER --> ADMIN_MW
    ADMIN_MW -->|"Check is_admin"| HANDLER_2["Admin Handler"]
```

## Auth Flow

```mermaid
sequenceDiagram
    participant Browser
    participant Web as C3-2: Web App
    participant API as C3-1: API Server
    participant Slack

    Browser->>Web: Click "Login with Slack"
    Web->>Slack: OAuth redirect
    Slack-->>Web: Authorization code
    Web->>API: POST /internal/auth/exchange { code }
    API->>Slack: Exchange code for user info
    Slack-->>API: User profile
    API->>API: Upsert user, create session
    API-->>Web: { session_token }
    Web->>Browser: Set session cookie
```

## Middleware Chain

### authMiddleware()

1. Extract `session_token` from request body
2. Look up session in production DB (always prod, never demo)
3. Check session not expired
4. Fetch user by `user_id`
5. If `session.is_demo` → wrap handler in `runWithDb(demoDb)`
6. Set `c.var.user` with `AuthenticatedUser`

### adminMiddleware()

1. Check `c.var.user.is_admin === true`
2. Return 403 if not admin

## Session Model

| Field | Description |
|-------|-------------|
| `token` | Random session token (primary key) |
| `user_id` | References `users.slack_id` |
| `expires_at` | Expiration timestamp |
| `is_demo` | Demo mode flag (V6 migration) |
| `created_at` | Creation timestamp |

Sessions are renewed when within `SESSION_RENEWAL_THRESHOLD_MS` (1 hour) of expiry.

## Dependencies

| Depends On | Purpose |
|------------|---------|
| c3-102 Database | Session and user lookup |

| Depended By | Purpose |
|-------------|---------|
| c3-101 HTTP API | All authenticated routes |
