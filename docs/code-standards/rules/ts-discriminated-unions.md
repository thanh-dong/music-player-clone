---
title: Discriminated Unions for State Variants
category: ts
impact: high
tags: types, unions, state
---

## Discriminated Unions for State Variants

Use discriminated unions for state variants. A literal type field acts as the discriminant.

```typescript
// incorrect
interface ApiResult {
  success: boolean;
  data?: Track[];
  error?: string;
}

// correct
type ApiResult =
  | { success: true; data: Track[] }
  | { success: false; error: string };
```
