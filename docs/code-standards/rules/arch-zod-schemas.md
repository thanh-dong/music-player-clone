---
title: Module-Scoped Zod Schemas
category: arch
impact: high
tags: validation, zod, schemas
---

## Module-Scoped Zod Schemas

Define Zod schemas at module scope. Reuse the same schema shape between server routes and server functions.

```typescript
// incorrect - inline schema
app.post("/tracks", async (c) => {
  const data = z.object({ title: z.string() }).parse(await c.req.json());
});

// correct - module-scoped
const addTrackSchema = z.object({
  title: z.string(),
  artist: z.string(),
  url: z.string().url(),
  duration: z.number().positive(),
});

app.post("/tracks", async (c) => {
  const [data, err] = await validate(addTrackSchema, c);
});
```
