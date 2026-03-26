## TypeScript Conventions

- Explicit return types on all exported functions
- `import type` for type-only imports
- `.js` extensions on all relative imports (ESM resolution)
- No `any` type -- use `unknown` or define a specific type
- Discriminated unions for state variants using a literal type field
