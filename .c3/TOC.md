# Table of Contents

## C3 Architecture Documentation

> Based on the [C4 Model](https://c4model.com/) - Context, Container, Component

### Overview
- [README](./README.md) - System overview and architecture summary

### C3-0: System Context Level
- [Context](./c3-0-context/README.md) - System context, actors, and boundaries

---

### C3-1: API Server (Container)
- [Container Overview](./c3-1-server/README.md) - Hono + Bun API server architecture
- [Components Overview](./c3-1-server/COMPONENTS.md) - Component level documentation

#### Server Components (c3-1XX)

| ID | Component | Description |
|----|-----------|-------------|
| [c3-101](./c3-1-server/c3-101-http-api/README.md) | HTTP API | Hono routes, validation, internal + public endpoints |
| [c3-102](./c3-1-server/c3-102-database/README.md) | Database | SQLite with WAL, 7 migration versions, demo DB routing |
| [c3-103](./c3-1-server/c3-103-realtime/README.md) | Real-Time | Socket.IO server, 18 event types, demo room isolation |
| [c3-104](./c3-1-server/c3-104-audio-pipeline/README.md) | Audio Pipeline | yt-dlp extraction, FFmpeg encoding, coalesced HTTP streaming, prefetch |
| [c3-105](./c3-1-server/c3-105-auth/README.md) | Auth & Sessions | Slack OAuth exchange, session validation, admin guard |
| [c3-106](./c3-1-server/c3-106-gamification/README.md) | Gamification | Points system, 7 achievement types, streak tracking |
| [c3-107](./c3-1-server/c3-107-queue-engine/README.md) | Queue Engine | Song submission, now-playing, auto-advance, daily reset |
| [c3-108](./c3-1-server/c3-108-slack-integration/README.md) | Slack Integration | Slash commands, bot notifications, signature verification |
| [c3-109](./c3-1-server/c3-109-listener-tracking/README.md) | Listener Tracking | In-memory listener dedup, debounced broadcast |

---

### C3-2: Web App (Container)
- [Container Overview](./c3-2-web/README.md) - TanStack Start web application architecture
- [Components Overview](./c3-2-web/COMPONENTS.md) - Component level documentation

#### Web Components (c3-2XX)

| ID | Component | Description |
|----|-----------|-------------|
| [c3-201](./c3-2-web/c3-201-server-functions/README.md) | Server Functions | Proxy layer via `forwardToServer()` to API server |
| [c3-202](./c3-2-web/c3-202-audio-player/README.md) | Audio Player | Web Audio API, Ogg Opus decoding, jitter buffer |
| [c3-203](./c3-2-web/c3-203-realtime-state/README.md) | Real-Time State | Socket.IO client, TanStack Query invalidation |
| [c3-204](./c3-2-web/c3-204-pages/README.md) | Pages | Dashboard, leaderboard, admin, auth route pages |
| [c3-205](./c3-2-web/c3-205-ui-components/README.md) | UI Components | Queue display, modals, controls, skeletons |
| [c3-206](./c3-2-web/c3-206-demo-mode/README.md) | Demo Mode | Guided tours, demo state machine, driver.js |

---

### Architecture Decision Records
- [ADR-001: C3 Architecture Adoption](./adr/adr-001-c3-adoption.md)
