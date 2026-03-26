---
paths:
  - "packages/server/**/*.ts"
---

## Hono/Bun Server Patterns

- Route groups as Hono sub-apps, exported and mounted on the main app
- Tuple-return `validate(schema, c)` helper for Zod validation in route handlers
- `c.json()` for all responses with `{ success, error?, data? }` envelope
- HTTP status codes: 400 validation, 403 auth/ownership, 409 conflicts
- Parameterized prepared statements for bun:sqlite -- never interpolate SQL
