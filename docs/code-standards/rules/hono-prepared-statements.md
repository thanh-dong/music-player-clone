---
title: Parameterized Prepared Statements
category: hono
impact: high
tags: database, sqlite, security
---

## Parameterized Prepared Statements

Use parameterized prepared statements for bun:sqlite queries. Never interpolate values into SQL strings.

```typescript
// incorrect
db.run(`INSERT INTO tracks VALUES ('${id}', '${title}')`);

// correct
const stmt = db.prepare(`
  INSERT INTO tracks (id, title, artist, duration, url)
  VALUES (?, ?, ?, ?, ?)
`);
stmt.run(id, title, artist, duration, url);
```
