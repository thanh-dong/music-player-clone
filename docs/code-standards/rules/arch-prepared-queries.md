---
title: Parameterized Database Queries
category: arch
impact: critical
tags: database, security, sqlite
---

## Parameterized Database Queries

Always use parameterized prepared statements for bun:sqlite queries. Never interpolate user input into SQL strings. This prevents SQL injection.

```typescript
// incorrect
db.run(`DELETE FROM tracks WHERE id = '${trackId}'`);
db.run(`SELECT * FROM playlists WHERE name = '${name}'`);

// correct
const deleteStmt = db.prepare("DELETE FROM tracks WHERE id = ?");
deleteStmt.run(trackId);

const findStmt = db.prepare("SELECT * FROM playlists WHERE name = ?");
findStmt.get(name);
```
