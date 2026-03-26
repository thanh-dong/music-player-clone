---
paths:
  - "packages/web/**/*.ts"
  - "packages/web/**/*.tsx"
---

## React/TanStack Patterns

- Props as `${Name}Props` interface, destructured in function signature with defaults
- Server functions: `createServerFn.inputValidator(zodSchema).handler()` chain
- Forward writes via `forwardToServer(path, body)` -- never direct fetch to internal API
- TanStack Query for data fetching with appropriate staleTime
- Tailwind variant styles as Record objects, concatenated with base styles
- Guard clauses with early `return null` for conditional rendering
