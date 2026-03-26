---
title: Consistent JSON Responses
category: hono
impact: high
tags: responses, hono, api
---

## Consistent JSON Responses

Use c.json() for all responses with appropriate HTTP status codes. Follow the { success, error?, data? } envelope for internal API.

```typescript
// incorrect
return new Response(JSON.stringify({ error: "Not found" }), { status: 404 });

// correct
return c.json({ success: false, error: "Not found" }, 404);
```
