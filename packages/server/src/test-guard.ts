// Preload guard: prevents `bun test` from using the dev database.
// Tests MUST run through `pnpm test:server` (scripts/run-tests.sh)
// which sets DATABASE_PATH to an isolated temp file per test.

const dbPath = process.env.DATABASE_PATH ?? "../../data/music-player.db";

if (dbPath === "../../data/music-player.db") {
  console.error(
    "\n  ERROR: Tests must not use the dev database.\n" +
      "  Run tests via `pnpm test:server` which isolates each test\n" +
      "  file with its own temp DB.\n" +
      "  Do NOT run `bun test` directly.\n",
  );
  process.exit(1);
}
