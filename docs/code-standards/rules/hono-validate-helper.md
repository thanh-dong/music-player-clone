---
title: Tuple-Return Zod Validation Helper
category: hono
impact: high
tags: validation, zod, routes
---

## Tuple-Return Zod Validation Helper

Use the tuple-return validate() helper for Zod validation in route handlers. Returns [data, null] on success, [null, errorResponse] on failure.

```typescript
// incorrect - inline validation
app.post("/tracks", async (c) => {
  const body = await c.req.json();
  const result = trackSchema.safeParse(body);
  if (!result.success) return c.json({ error: result.error }, 400);
});

// correct - validate helper
app.post("/tracks", async (c) => {
  const [data, errorResponse] = await validate(trackSchema, c);
  if (!data) return errorResponse;
  // use data (fully typed)
});
```
