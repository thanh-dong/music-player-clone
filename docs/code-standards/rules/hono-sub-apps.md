---
title: Route Groups as Hono Sub-Apps
category: hono
impact: high
tags: routes, hono, structure
---

## Route Groups as Hono Sub-Apps

Route groups as Hono sub-apps exported and mounted on the main app. Keeps route files self-contained.

```typescript
// incorrect - routes defined directly on main app
app.post("/internal/tracks", async (c) => { /* ... */ });
app.post("/internal/playlists", async (c) => { /* ... */ });

// correct - sub-app mounted
// routes/internal.ts
const app = new Hono();
app.post("/tracks", async (c) => { /* ... */ });
export { app as internalRoutes };

// index.ts
app.route("/internal", internalRoutes);
```
