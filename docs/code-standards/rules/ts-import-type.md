---
title: Use import type for Type-Only Imports
category: ts
impact: high
tags: types, imports, esm
---

## Use import type for Type-Only Imports

Ensures types are erased at compile time and clarifies intent.

```typescript
// incorrect
import { Track, PlayerState } from "@music-player/shared";

// correct (when only used as types)
import type { Track } from "@music-player/shared";
import { PlayerState } from "@music-player/shared";
```
