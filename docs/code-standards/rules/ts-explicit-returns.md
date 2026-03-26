---
title: Explicit Return Types on Exports
category: ts
impact: high
tags: types, functions, exports
---

## Explicit Return Types on Exports

Prevents accidental type widening and improves readability for consumers.

```typescript
// incorrect
export function getTrack(id: string) {
  return tracks.find(t => t.id === id);
}

// correct
export function getTrack(id: string): Track | undefined {
  return tracks.find(t => t.id === id);
}
```
