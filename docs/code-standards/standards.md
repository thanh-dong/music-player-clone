## Music Player Code Standards

20 rules across 4 categories. Follow these conventions when writing or modifying code in this project.

---

## TypeScript Conventions

### Explicit Return Types on Exports

Prevents accidental type widening and improves readability for consumers.

```typescript
// incorrect
export function getTrack(id: string) {
  return tracks.find(t => t.id === id);
}

// correct
export function getTrack(id: string): Track | undefined {
  return tracks.find(t => t.id === id);
}
```

### Use import type for Type-Only Imports

Ensures types are erased at compile time and clarifies intent.

```typescript
// incorrect
import { Track, PlayerState } from "@music-player/shared";

// correct (when only used as types)
import type { Track } from "@music-player/shared";
import { PlayerState } from "@music-player/shared";
```

### ESM Extensions on Relative Imports

Include .js extensions on all relative imports. Required for ESM resolution in both Bun and Node.

```typescript
// incorrect
import { PORT } from "./lib/config";

// correct
import { PORT } from "./lib/config.js";
```

### No any Type

Never use any. Use unknown for truly unknown data, or define a specific type.

```typescript
// incorrect
function handleData(data: any) { return data.value; }

// correct
function handleData(data: unknown): string {
  if (typeof data === "object" && data !== null && "value" in data) {
    return String((data as { value: unknown }).value);
  }
  throw new Error("Invalid data");
}
```

### Discriminated Unions for State Variants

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

---

## Hono/Bun Server Patterns

### Route Groups as Hono Sub-Apps

Route groups as Hono sub-apps exported and mounted on the main app. Keeps route files self-contained.

```typescript
// incorrect - routes defined directly on main app
app.post("/internal/tracks", async (c) => { /* ... */ });
app.post("/internal/playlists", async (c) => { /* ... */ });

// correct - sub-app mounted
// routes/internal.ts
const app = new Hono();
app.post("/tracks", async (c) => { /* ... */ });
export { app as internalRoutes };

// index.ts
app.route("/internal", internalRoutes);
```

### Tuple-Return Zod Validation Helper

Use the tuple-return validate() helper for Zod validation in route handlers. Returns [data, null] on success, [null, errorResponse] on failure.

```typescript
// incorrect - inline validation
app.post("/tracks", async (c) => {
  const body = await c.req.json();
  const result = trackSchema.safeParse(body);
  if (!result.success) return c.json({ error: result.error }, 400);
});

// correct - validate helper
app.post("/tracks", async (c) => {
  const [data, errorResponse] = await validate(trackSchema, c);
  if (!data) return errorResponse;
  // use data (fully typed)
});
```

### Consistent JSON Responses

Use c.json() for all responses with appropriate HTTP status codes. Follow the { success, error?, data? } envelope for internal API.

```typescript
// incorrect
return new Response(JSON.stringify({ error: "Not found" }), { status: 404 });

// correct
return c.json({ success: false, error: "Not found" }, 404);
```

### Parameterized Prepared Statements

Use parameterized prepared statements for bun:sqlite queries. Never interpolate values into SQL strings.

```typescript
// incorrect
db.run(`INSERT INTO tracks VALUES ('${id}', '${title}')`);

// correct
const stmt = db.prepare(`
  INSERT INTO tracks (id, title, artist, duration, url)
  VALUES (?, ?, ?, ?, ?)
`);
stmt.run(id, title, artist, duration, url);
```

---

## React/TanStack Patterns

### Named Props Interface with Destructuring

Define props as ${ComponentName}Props interface. Destructure in the function signature with defaults.

```typescript
// incorrect
export function Button(props: { label: string; onClick: () => void }) {
  return <button onClick={props.onClick}>{props.label}</button>;
}

// correct
interface PlayButtonProps {
  children: ReactNode;
  variant?: "default" | "primary" | "danger";
  onClick?: () => void;
  disabled?: boolean;
}

export function PlayButton({
  children,
  variant = "default",
  onClick,
  disabled = false,
}: PlayButtonProps) { /* ... */ }
```

### Server Function Chain Pattern

Server functions use createServerFn with .inputValidator(zodSchema).handler() chain. They forward to the API server via forwardToServer.

```typescript
// incorrect - direct fetch in server function
export const addTrack = createServerFn({ method: "POST" })
  .handler(async ({ data }) => {
    const res = await fetch("http://localhost:3001/internal/tracks", { /* ... */ });
  });

// correct - proxy via helper
export const addTrack = createServerFn({ method: "POST" })
  .inputValidator(z.object({
    title: z.string(),
    artist: z.string(),
    url: z.string().url(),
    duration: z.number(),
  }))
  .handler(async ({ data }) => {
    return forwardToServer<Track>("/tracks", data);
  });
```

### TanStack Query Data Fetching

Use TanStack Query for all data fetching with appropriate staleTime. Prefer queryOptions factory functions for type-safe, reusable query configurations.

```typescript
// incorrect - manual fetch in useEffect
useEffect(() => {
  fetch("/api/tracks").then(res => res.json()).then(setTracks);
}, []);

// correct - TanStack Query
const { data: tracks } = useQuery({
  queryKey: ["tracks"],
  queryFn: () => fetchTracks(),
  staleTime: 60_000,
});
```

### Tailwind Variant Record Objects

Define variant styles as a Record object. Concatenate with base styles via template literals.

```tsx
// incorrect - inline conditional classes
<button className={`px-4 py-2 ${variant === "primary" ? "bg-indigo-600 text-white" : "bg-gray-100 text-gray-900"}`}>

// correct - variant object
const variants = {
  default: "bg-gray-100 text-gray-900 hover:bg-gray-200",
  primary: "bg-indigo-600 text-white hover:bg-indigo-700",
  danger: "bg-red-600 text-white hover:bg-red-700",
};
<button className={`${baseStyles} ${variants[variant]}`}>
```

### Guard Clauses with Early Return

Use guard clauses with early return null for conditional rendering. Avoids deep nesting.

```typescript
// incorrect
export function NowPlaying({ track }: Props) {
  return (
    <div>
      {track && (
        <div className="flex items-center gap-3">
          <img src={track.coverUrl} />
          <span>{track.title}</span>
        </div>
      )}
    </div>
  );
}

// correct
export function NowPlaying({ track }: Props) {
  if (!track) return null;
  return (
    <div className="flex items-center gap-3">
      <img src={track.coverUrl} />
      <span>{track.title}</span>
    </div>
  );
}
```

---

## Architecture Rules

### Package Dependency Direction

@music-player/shared has zero runtime dependencies. @music-player/server imports only from shared. @music-player/web never writes to DB directly -- all writes proxy through server via HTTP.

```typescript
// incorrect - web importing db
import { db } from "bun:sqlite";
db.run("INSERT INTO tracks ...");

// correct - web proxies via server function
return forwardToServer<Track>("/tracks", data);
```

### Module-Scoped Zod Schemas

Define Zod schemas at module scope. Reuse the same schema shape between server routes and server functions.

```typescript
// incorrect - inline schema
app.post("/tracks", async (c) => {
  const data = z.object({ title: z.string() }).parse(await c.req.json());
});

// correct - module-scoped
const addTrackSchema = z.object({
  title: z.string(),
  artist: z.string(),
  url: z.string().url(),
  duration: z.number().positive(),
});

app.post("/tracks", async (c) => {
  const [data, err] = await validate(addTrackSchema, c);
});
```

### Consistent Error Response Envelope

Use consistent HTTP status codes: 400 for validation errors, 403 for auth/ownership failures, 409 for conflicts. Always include { success: false, error: string }.

```typescript
// incorrect - mixed formats
return c.json({ msg: "bad request" }, 400);
return c.text("forbidden", 403);

// correct - consistent envelope
return c.json({ success: false, error: "Invalid track URL" }, 400);
return c.json({ success: false, error: "Not authorized" }, 403);
return c.json({ success: false, error: "Track already exists" }, 409);
```

### File Naming Conventions

kebab-case for utility and service files. PascalCase for React components.

```
// incorrect
packages/server/src/lib/queryHelpers.ts
packages/web/src/components/ui/play_button.tsx

// correct
packages/server/src/lib/query-helpers.ts
packages/web/src/components/ui/PlayButton.tsx
```

### Shared Constants for Magic Numbers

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

### Parameterized Database Queries

Always use parameterized prepared statements for bun:sqlite queries. Never interpolate user input into SQL strings. This prevents SQL injection.

```typescript
// incorrect
db.run(`DELETE FROM tracks WHERE id = '${trackId}'`);
db.run(`SELECT * FROM playlists WHERE name = '${name}'`);

// correct
const deleteStmt = db.prepare("DELETE FROM tracks WHERE id = ?");
deleteStmt.run(trackId);

const findStmt = db.prepare("SELECT * FROM playlists WHERE name = ?");
findStmt.get(name);
```
