# c3-102: Database

> Part of [C3-1: API Server](../README.md)

## Overview

| Aspect | Value |
|--------|-------|
| **Engine** | SQLite via bun:sqlite |
| **Mode** | WAL (Write-Ahead Logging) |
| **Code Location** | `packages/server/src/lib/db.ts`, `db-schema.ts` |
| **Tables** | 13 |
| **Migrations** | 7 versions |

SQLite database with a transparent proxy pattern that routes queries to either the production database or an in-memory demo database based on request context.

## Component Diagram

```mermaid
flowchart TB
    subgraph c3_102["c3-102: Database"]
        PROXY["db Proxy\n(AsyncLocalStorage)"]
        PROD_DB[(Production SQLite)]
        DEMO_DB[(Demo SQLite\nin-memory)]
        MIGRATIONS["Schema Migrations\n(V1-V7)"]
    end

    REQUEST["Incoming Request"]
    REQUEST --> PROXY
    PROXY -->|"Normal request"| PROD_DB
    PROXY -->|"Demo session"| DEMO_DB
    MIGRATIONS -->|"runMigrations()"| PROD_DB
    MIGRATIONS -->|"runMigrations()"| DEMO_DB
```

## Context Routing

The `db` export is an `AsyncLocalStorage`-backed `Proxy`. When middleware detects a demo session (`sessions.is_demo = 1`), it wraps the handler in `runWithDb(demoDb, handler)`, transparently routing all `db.*` calls to the in-memory demo database.

```typescript
// All modules import the same db proxy
import { db } from "./db.js";

// Normal context → production DB
// Demo context → in-memory demo DB (set by authMiddleware)
db.prepare("SELECT * FROM songs WHERE date = ?").all(today);
```

## Schema (13 Tables)

| Table | Purpose | Key Columns |
|-------|---------|-------------|
| `users` | Slack profiles | slack_id, display_name, points, streak_days, is_admin |
| `sessions` | Auth sessions | token, user_id, expires_at, is_demo (V6) |
| `songs` | Submitted songs | youtube_id, title, genre, status, played (V7), duration_seconds (V5) |
| `votes` | Song votes | song_id + user_id (composite PK) |
| `flags` | Song flags | song_id + user_id (composite PK), reason |
| `blacklisted_songs` | Admin-blocked songs | youtube_id, blocked_by |
| `blocked_genres` | Admin-blocked genres | genre, blocked_by |
| `history` | Daily snapshots | date, songs_json |
| `skips` | Weekly skip usage | user_id, week, used_count |
| `achievements` | Earned badges | user_id, type, earned_at |
| `point_events` | Points ledger | user_id, delta, reason, ref_id |
| `app_state` | Key-value store | key, value |
| `_migrations` | Version tracking | version, applied_at |

## Song Status Values

| Status | Meaning |
|--------|---------|
| `active` | In the current queue |
| `suspended` | Flagged by 5+ users |
| `blacklisted` | Admin-blocked |
| `removed` | Admin-removed |

Note: `played` is a separate boolean column (V7), not a status. Songs with `played = 1` sink to the bottom of the queue for replay ordering.

## Migration History

| Version | Changes |
|---------|---------|
| V1 | Core tables: users, sessions, songs, votes |
| V2 | Flags, blacklist, blocked_genres |
| V3 | History, skips, achievements, point_events, app_state |
| V4 | Indexes for performance |
| V5 | `songs.duration_seconds` column |
| V6 | `sessions.is_demo` column |
| V7 | `songs.played` column |

## Demo Database

| Aspect | Detail |
|--------|--------|
| Location | `{DATABASE_PATH}-demo.db` |
| Lifecycle | Created on demo start, destroyed on reset |
| Seed Data | 4 users, 13 songs, votes, flags, achievements |
| Cleanup | Deletes WAL/SHM journal files to prevent corruption |

## Dependencies

| Depends On | Purpose |
|------------|---------|
| bun:sqlite | Database driver |
| AsyncLocalStorage | Request-scoped DB routing |

| Depended By | Purpose |
|-------------|---------|
| All other components | Data persistence |
