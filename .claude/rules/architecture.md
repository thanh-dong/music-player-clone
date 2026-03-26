## Architecture Rules

- Module boundaries: `@music-player/shared` has zero deps, `@music-player/web` never writes to DB directly
- All writes proxy through `forwardToServer()` to `@music-player/server` internal API
- Magic numbers in `packages/shared/src/constants.ts` with UPPER_SNAKE_CASE
- File naming: kebab-case for utils/services, PascalCase for React components
- Never expose `/internal/*` routes externally -- localhost-only between web and server
- Zod schemas defined at module scope, reused between server routes and server functions
- Error responses follow `{ success, error?, data? }` envelope with correct HTTP codes
- Parameterized prepared statements for all bun:sqlite queries -- never interpolate SQL
