---
name: hexagonal-architecture
description: Enforce hexagonal architecture boundaries when adding new domains, creating cross-domain routes, or modifying domain interactions. Use before creating new features that span multiple domains.
---

# Hexagonal Architecture

## Overview

This project uses hexagonal architecture (ports & adapters) to isolate domains within the monorepo server. Each domain is a self-contained hexagon that owns its own database tables, business logic, routes, and types. Domains never reach into each other's internals — they communicate exclusively through internal API routes.

## When This Skill Applies

Invoke this skill when:
- Creating a new domain/feature area (e.g., game, chat, analytics)
- Adding routes that need data from another domain
- Modifying database schema or queries
- Reviewing code that touches multiple domains
- Unsure whether an import or DB query crosses a domain boundary

## Core Principles

### 1. Domain Ownership

Each domain owns **everything** about its concern:
- **Tables**: Only the owning domain creates, reads, writes, or migrates its tables
- **Business logic**: Services, helpers, and validation live inside the domain
- **Routes**: Each domain exports its own Hono sub-app
- **Types**: Domain-specific types live in the domain directory

### 2. Communication Through Ports Only

Domains talk to each other **exclusively** through internal HTTP API routes. Never:
- Import a function from another domain's `lib/` or `services/`
- Query another domain's database tables directly
- Access another domain's in-memory state
- Share database connections across domain boundaries

### 3. Shared Kernel

`@music-player/shared` is the **only** cross-cutting layer. It contains:
- Types and interfaces used by multiple domains
- Constants (magic numbers, enums)
- Pure utility functions with zero side effects

The shared package **never** contains domain logic, database access, or route handlers.

## Domain Directory Structure

```
packages/server/src/
  domains/
    music/                    ← The music domain (existing core)
      routes/
        internal/             ← Hono sub-apps mounted on /internal/music/*
          songs.ts
          playlist.ts
          votes.ts
          ...
      lib/                    ← Domain business logic
        add-song.ts
        now-playing.ts
        stream-session.ts
        ...
      db/                     ← Domain schema + migrations
        schema.ts
        queries.ts
      types.ts                ← Domain-specific types
      index.ts                ← Exports the Hono sub-app

    game/                     ← A new game domain (example)
      routes/
        internal/
          matches.ts
          scores.ts
      lib/
        match-engine.ts
        scoring.ts
      db/
        schema.ts
        queries.ts
      types.ts
      index.ts
```

## Rules

### STRICT — Never Violate

| # | Rule | Why |
|---|------|-----|
| 1 | **Never import from another domain's directory** | Breaks encapsulation. If `game/` imports from `music/lib/`, changing music internals breaks game. |
| 2 | **Never query another domain's tables** | Each domain owns its schema. Direct queries create hidden coupling that breaks during migrations. |
| 3 | **Never share DB prepared statements across domains** | Statements are domain internals. Sharing them leaks schema knowledge. |
| 4 | **Cross-domain data flows through `/internal/*` routes only** | HTTP is the contract. Routes are versioned, validated, and independently deployable. |
| 5 | **Each domain manages its own migrations** | A domain's schema is its private concern. Never modify another domain's migration files. |

### REQUIRED — For Every New Domain

| # | Rule |
|---|------|
| 6 | New domain gets its own directory under `packages/server/src/domains/` |
| 7 | Domain exports a single Hono sub-app from `index.ts` |
| 8 | Domain's Hono sub-app is mounted in the server's main `index.ts` |
| 9 | Domain-specific types go in the domain's `types.ts`, shared types go in `@music-player/shared` |
| 10 | Domain migrations are registered in the domain's `db/schema.ts` and called during server startup |

### WHEN TO CREATE A NEW INTERNAL ROUTE

Create a new `/internal/*` route when a domain needs to:

- **Read data owned by another domain** — e.g., game needs the current song → call `GET /internal/music/now-playing`
- **Trigger an action in another domain** — e.g., game awards bonus → call `POST /internal/music/add-points`
- **Validate state in another domain** — e.g., game checks if user exists → call `GET /internal/music/user/:id`

The **providing domain** creates and owns the route. The **consuming domain** calls it via HTTP.

```typescript
// BAD — game directly queries music's songs table
import { db } from "../../domains/music/lib/db.js";
const song = db.prepare("SELECT * FROM songs WHERE id = ?1").get(songId);

// GOOD — game calls music's internal API
const res = await fetch(`${SERVER_URL}/internal/music/songs/${songId}`, {
  headers: { "x-internal-secret": INTERNAL_API_SECRET },
});
const { data: song } = await res.json();
```

## Adding a New Domain — Checklist

1. Create directory: `packages/server/src/domains/<name>/`
2. Create sub-directories: `routes/internal/`, `lib/`, `db/`
3. Define domain types in `types.ts`
4. Define schema migrations in `db/schema.ts`
5. Create Hono sub-app in `index.ts`
6. Mount sub-app in server `index.ts`: `app.route("/internal/<name>", domainRoutes)`
7. If the domain needs data from other domains, identify which internal routes to call
8. If other domains will need this domain's data, create internal routes that expose it
9. Add domain to CLAUDE.md under the domains section
10. Register migrations in server startup

## Cross-Domain Communication Patterns

### Pattern A: Domain reads from another domain

```
Game needs current song info:
  Game → HTTP GET /internal/music/now-playing → Music domain responds with song data
```

### Pattern B: Domain triggers action in another domain

```
Game awards points to winner:
  Game → HTTP POST /internal/music/add-points { userId, points, reason } → Music domain updates user
```

### Pattern C: Domain listens to another domain's events

```
Game reacts to song changes:
  Music emits Socket.IO event "nowplaying:changed"
  Game's client-side code listens and updates game state
```

Socket.IO events are the **read-only broadcast** channel. For writes, always use HTTP routes.

## Anti-Patterns

| Anti-Pattern | Correct Approach |
|-------------|-----------------|
| `import { getUserPoints } from "../music/lib/points.js"` | Call `GET /internal/music/user/:id/points` |
| `db.prepare("SELECT * FROM songs WHERE ...")` in game code | Call `GET /internal/music/songs?filter=...` |
| Adding game columns to the `songs` table | Create a `game_songs` table in the game domain |
| Sharing the `db` instance between domains | Each domain gets its own queries module |
| Putting game types in `@music-player/shared` when only game uses them | Put them in `domains/game/types.ts` |
| Reading another domain's `.env` vars | Pass config through the route contract |

## Migration Strategy for Existing Code

The existing codebase predates this hexagonal structure. When refactoring:

1. **Don't refactor everything at once** — migrate domain by domain
2. **Music is the first domain** — existing `lib/` and `routes/internal/` become `domains/music/`
3. **New domains start clean** — follow this structure from day one
4. **Existing routes are stable** — don't break them; add new domain-specific routes alongside
