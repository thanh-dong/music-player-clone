---
title: No any Type
category: ts
impact: high
tags: types, safety, typescript
---

## No any Type

Never use any. Use unknown for truly unknown data, or define a specific type.

```typescript
// incorrect
function handleData(data: any) { return data.value; }

// correct
function handleData(data: unknown): string {
  if (typeof data === "object" && data !== null && "value" in data) {
    return String((data as { value: unknown }).value);
  }
  throw new Error("Invalid data");
}
```
