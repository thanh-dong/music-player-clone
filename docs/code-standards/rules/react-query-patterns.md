---
title: TanStack Query Data Fetching
category: react
impact: high
tags: query, data-fetching, caching
---

## TanStack Query Data Fetching

Use TanStack Query for all data fetching with appropriate staleTime. Prefer queryOptions factory functions for type-safe, reusable query configurations.

```typescript
// incorrect - manual fetch in useEffect
useEffect(() => {
  fetch("/api/tracks").then(res => res.json()).then(setTracks);
}, []);

// correct - TanStack Query
const { data: tracks } = useQuery({
  queryKey: ["tracks"],
  queryFn: () => fetchTracks(),
  staleTime: 60_000,
});
```
