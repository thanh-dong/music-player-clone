## Post-Implementation Checklist

- Exported functions have explicit return types
- Type-only imports use `import type`
- Relative imports include `.js` extension
- No `any` type anywhere
- Routes are Hono sub-apps mounted on main app
- Zod validation uses `validate()` tuple-return helper
- Responses use `c.json()` with `{ success, error?, data? }` envelope
- SQL queries use parameterized prepared statements
- Props defined as `${Name}Props` interface, destructured in signature
- Server functions use `createServerFn.inputValidator(zod).handler()` chain
- Tailwind variants stored in Record objects
- Guard clauses use early `return null`
- Module boundaries respected (shared has no deps, web never writes DB directly)
- Magic numbers defined in shared constants
- File names use kebab-case (utils) or PascalCase (components)
