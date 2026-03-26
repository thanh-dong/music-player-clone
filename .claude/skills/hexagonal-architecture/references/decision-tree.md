# Hexagonal Architecture Decision Tree

Use this when you're unsure whether to import directly or create an internal route.

## "Should I import this?"

```
Does the file I'm importing from live in my domain's directory?
├── YES → Import is fine
└── NO
    ├── Is it in @music-player/shared? → Import is fine (types, constants, utils only)
    ├── Is it in another domain's directory? → STOP. Never import. Use internal route.
    └── Is it a top-level server utility (middleware, validate, broadcast)?
        → Import is fine (shared infrastructure, not domain logic)
```

## "Should I query this table?"

```
Does my domain own this table (defined in my domain's db/schema.ts)?
├── YES → Query it directly with prepared statements
└── NO → STOP. Call the owning domain's internal route instead.
```

## "Should I create a new internal route?"

```
Does another domain need data or actions from my domain?
├── YES
│   ├── Is there an existing route that provides this? → Use it
│   └── No existing route? → Create one in my domain's routes/internal/
└── NO → Don't create a route. Keep it as a domain-internal function.
```

## "Where should this type go?"

```
Is the type used by more than one domain?
├── YES → @music-player/shared
└── NO
    ├── Is it used only in my domain's server code? → domains/<name>/types.ts
    └── Is it used only in the web UI for my domain? → packages/web/src/features/<name>/types.ts
```

## "Where should this migration go?"

```
Does the migration modify tables owned by my domain?
├── YES → domains/<name>/db/schema.ts
└── NO → STOP. You're modifying another domain's schema. Ask the owning domain to expose what you need via a route.
```
