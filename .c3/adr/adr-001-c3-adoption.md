# ADR-001: Adopt C3 Architecture Documentation

**Status:** Accepted
**Date:** 2026-03-05

## Context

SilentiumFM is a feature-complete music voting and streaming web app spanning 3 packages, 13 database tables, 45+ API endpoints, 14 Socket.IO event types, and a server-side audio streaming pipeline. As the codebase has grown through 5 development phases, understanding the full architecture requires reading across many files and modules.

The team uses C3 (Context-Container-Component) documentation across multiple projects (auth-mod, music-bot, gen-barcode, pvs-core, docliq-app) as a standard approach to architecture documentation. This is a subset of the C4 Model by Simon Brown, excluding the Code level which is handled directly in the codebase.

## Decision

Adopt C3 architecture documentation for SilentiumFM with the following structure:

```
.c3/
├── README.md                    System overview + container diagram
├── TOC.md                       Navigation index
├── c3-0-context/                System context (actors, external systems)
├── c3-1-server/                 API Server container (8 components)
│   ├── c3-101 HTTP API
│   ├── c3-102 Database
│   ├── c3-103 Real-Time
│   ├── c3-104 Audio Pipeline
│   ├── c3-105 Auth & Sessions
│   ├── c3-106 Gamification
│   ├── c3-107 Queue Engine
│   └── c3-108 Slack Integration
├── c3-2-web/                    Web App container (6 components)
│   ├── c3-201 Server Functions
│   ├── c3-202 Audio Player
│   ├── c3-203 Real-Time State
│   ├── c3-204 Pages
│   ├── c3-205 UI Components
│   └── c3-206 Demo Mode
└── adr/                         Architecture Decision Records
```

### Key Decisions

1. **Two containers:** `@music-player/server` and `@music-player/web` are the separately deployable units. `@music-player/shared` is a compile-time library, not a container.
2. **Component numbering:** Server components use 101-108, web components use 201-206.
3. **Mermaid diagrams:** All diagrams use Mermaid syntax (no ASCII art), consistent with other team projects.
4. **Code location mapping:** Every component explicitly states which source files it spans.

## Consequences

### Positive
- Consistent with team's established C3 documentation standard across 5+ projects
- New team members can understand the system at multiple zoom levels
- Component boundaries make it clear where to add new functionality
- Dependency matrices help identify coupling and refactoring opportunities
- Mermaid diagrams render natively on GitHub

### Negative
- Documentation maintenance overhead (must update when architecture changes)
- 20+ markdown files to keep in sync with code

### Risks
- Documentation drift if not updated during feature work (mitigation: review .c3 in PR checklist)

## References

- [C4 Model](https://c4model.com/) by Simon Brown
- [System Context](../c3-0-context/README.md)
- [API Server Container](../c3-1-server/README.md)
- [Web App Container](../c3-2-web/README.md)
