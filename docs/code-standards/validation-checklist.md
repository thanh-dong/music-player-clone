## Music Player Code Standards Validation Checklist

Run through this checklist after each implementation step. Only check items relevant to the code that was changed.

## TypeScript

- [ ] Exported functions have explicit return types
- [ ] Type-only imports use `import type`
- [ ] Relative imports include `.js` extension
- [ ] No `any` type anywhere
- [ ] State variants use discriminated unions

## Hono/Bun Server

- [ ] Routes are Hono sub-apps mounted on main app
- [ ] Zod validation uses `validate()` tuple-return helper
- [ ] Responses use `c.json()` with correct status codes
- [ ] SQL queries use parameterized prepared statements

## React/TanStack

- [ ] Props defined as `${Name}Props` interface, destructured in signature
- [ ] Server functions use `createServerFn.inputValidator(zod).handler()` chain
- [ ] Data fetching uses TanStack Query with appropriate staleTime
- [ ] Tailwind variants stored in Record objects
- [ ] Guard clauses use early `return null`

## Architecture

- [ ] Module boundaries respected (shared has no deps, web never writes DB directly)
- [ ] Zod schemas defined at module scope
- [ ] Error responses follow `{ success, error }` envelope with correct HTTP codes
- [ ] File names use kebab-case (utils) or PascalCase (components)
- [ ] Magic numbers defined in shared constants
- [ ] Database queries use parameterized prepared statements
