---
title: Consistent Error Response Envelope
category: arch
impact: high
tags: errors, api, responses
---

## Consistent Error Response Envelope

Use consistent HTTP status codes: 400 for validation errors, 403 for auth/ownership failures, 409 for conflicts. Always include { success: false, error: string }.

```typescript
// incorrect - mixed formats
return c.json({ msg: "bad request" }, 400);
return c.text("forbidden", 403);

// correct - consistent envelope
return c.json({ success: false, error: "Invalid track URL" }, 400);
return c.json({ success: false, error: "Not authorized" }, 403);
return c.json({ success: false, error: "Track already exists" }, 409);
```
