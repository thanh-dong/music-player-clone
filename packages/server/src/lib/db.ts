import { Database } from "bun:sqlite";
import { AsyncLocalStorage } from "node:async_hooks";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DATABASE_PATH } from "./config.js";
import { runMigrations, syncAdminRole } from "./db-schema.js";

mkdirSync(dirname(DATABASE_PATH), { recursive: true });

const prodDb = new Database(DATABASE_PATH);
prodDb.exec("PRAGMA journal_mode = WAL");
prodDb.exec("PRAGMA foreign_keys = ON");

runMigrations(prodDb);
syncAdminRole(prodDb);

process.on("SIGTERM", () => {
  console.log("Closing database connection...");
  prodDb.close();
  process.exit(0);
});

// ── Request-scoped DB routing ────────────────────────────────────────

const dbStorage = new AsyncLocalStorage<Database>();

// Track database names for debugging
const dbNames = new WeakMap<Database, string>();
dbNames.set(prodDb, "prod");

export function setDbName(db: Database, name: string): void {
  dbNames.set(db, name);
}

export function getDbName(db: Database): string {
  return dbNames.get(db) ?? "unknown";
}

/** Returns the current request's DB (demo or prod). */
export function getActiveDb(): Database {
  return dbStorage.getStore() ?? prodDb;
}

/** Run a callback with a specific DB as the active database. */
export function runWithDb<T>(database: Database, fn: () => T): T {
  return dbStorage.run(database, fn);
}

/** Check if the current request is using a non-prod DB. */
export function isDemoContext(): boolean {
  const store = dbStorage.getStore();
  const isDemo = store !== undefined && store !== prodDb;
  return isDemo;
}

// ── Proxy: transparent DB routing for all imports of `db` ────────────

const db: Database = new Proxy(prodDb, {
  get(_target, prop: string | symbol, _receiver) {
    const currentDb = getActiveDb();
    const value = Reflect.get(currentDb, prop);
    if (typeof value === "function") {
      return value.bind(currentDb);
    }
    return value;
  },
});

export { db, prodDb };
export default db;
