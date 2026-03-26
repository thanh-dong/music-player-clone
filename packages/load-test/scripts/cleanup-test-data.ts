/**
 * Removes all load test data from the database.
 * Run with: bun run scripts/cleanup-test-data.ts
 */
import { Database } from "bun:sqlite";
import { resolve } from "node:path";

const DB_PATH = process.env.DATABASE_PATH ?? resolve(import.meta.dir, "../../../data/load-test.db");

console.log(`Cleaning up database: ${DB_PATH}`);

const db = new Database(DB_PATH);

db.exec(`
  DELETE FROM votes WHERE user_id LIKE 'loadtest-user-%';
  DELETE FROM flags WHERE user_id LIKE 'loadtest-user-%';
  DELETE FROM skips WHERE user_id LIKE 'loadtest-user-%';
  DELETE FROM achievements WHERE user_id LIKE 'loadtest-user-%';
  DELETE FROM point_events WHERE user_id LIKE 'loadtest-user-%';
  DELETE FROM songs WHERE added_by LIKE 'loadtest-user-%';
  DELETE FROM sessions WHERE user_id LIKE 'loadtest-user-%';
  DELETE FROM users WHERE slack_id LIKE 'loadtest-user-%';
`);

console.log("Load test data cleaned up.");
db.close();
