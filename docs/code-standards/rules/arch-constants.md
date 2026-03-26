---
title: Shared Constants for Magic Numbers
category: arch
impact: medium
tags: constants, shared, naming
---

## Shared Constants for Magic Numbers

All magic numbers go in packages/shared/src/constants.ts with UPPER_SNAKE_CASE names.

```typescript
// incorrect
if (volume < 0.1) { /* ... */ }
seekTo(currentTime + 10);

// correct
import { VOLUME_STEP, SEEK_STEP_SECONDS } from "@music-player/shared";
if (volume < VOLUME_STEP) { /* ... */ }
seekTo(currentTime + SEEK_STEP_SECONDS);
```
