---
title: File Naming Conventions
category: arch
impact: medium
tags: naming, files, conventions
---

## File Naming Conventions

kebab-case for utility and service files. PascalCase for React components.

```
// incorrect
packages/server/src/lib/queryHelpers.ts
packages/web/src/components/ui/play_button.tsx

// correct
packages/server/src/lib/query-helpers.ts
packages/web/src/components/ui/PlayButton.tsx
```
