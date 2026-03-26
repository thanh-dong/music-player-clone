---
title: Package Dependency Direction
category: arch
impact: critical
tags: architecture, modules, boundaries
---

## Package Dependency Direction

@music-player/shared has zero runtime dependencies. @music-player/server imports only from shared. @music-player/web never writes to DB directly -- all writes proxy through server via HTTP.

```typescript
// incorrect - web importing db
import { db } from "bun:sqlite";
db.run("INSERT INTO tracks ...");

// correct - web proxies via server function
return forwardToServer<Track>("/tracks", data);
```
