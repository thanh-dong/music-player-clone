---
title: Server Function Chain Pattern
category: react
impact: high
tags: server-functions, tanstack, proxy
---

## Server Function Chain Pattern

Server functions use createServerFn with .inputValidator(zodSchema).handler() chain. They forward to the API server via forwardToServer.

```typescript
// incorrect - direct fetch in server function
export const addTrack = createServerFn({ method: "POST" })
  .handler(async ({ data }) => {
    const res = await fetch("http://localhost:3001/internal/tracks", { /* ... */ });
  });

// correct - proxy via helper
export const addTrack = createServerFn({ method: "POST" })
  .inputValidator(z.object({
    title: z.string(),
    artist: z.string(),
    url: z.string().url(),
    duration: z.number(),
  }))
  .handler(async ({ data }) => {
    return forwardToServer<Track>("/tracks", data);
  });
```
