---
title: ESM Extensions on Relative Imports
category: ts
impact: high
tags: imports, esm, modules
---

## ESM Extensions on Relative Imports

Include .js extensions on all relative imports. Required for ESM resolution in both Bun and Node.

```typescript
// incorrect
import { PORT } from "./lib/config";

// correct
import { PORT } from "./lib/config.js";
```
