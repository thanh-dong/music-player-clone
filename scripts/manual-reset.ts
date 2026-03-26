/**
 * Trigger a manual daily reset (in-process).
 *
 * Usage (stop the dev server first — this script binds to the same port):
 *
 *   cd packages/server && bun --env-file=../../.env src/scripts/manual-reset.ts
 *
 * Or from the project root:
 *
 *   bun --env-file=.env --cwd packages/server ../../scripts/manual-reset.ts
 *
 * What it does:
 *   - Boots the server module graph (DB, Socket.IO, etc.)
 *   - Calls triggerManualReset() which archives yesterday's songs,
 *     posts the Slack recap, and updates streaks
 *   - Exits
 */

import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Ensure CWD is packages/server so DATABASE_PATH resolves correctly
const scriptDir = fileURLToPath(new URL(".", import.meta.url));
const serverDir = resolve(scriptDir, "../packages/server");
process.chdir(serverDir);

const { triggerManualReset } = await import("../packages/server/src/lib/reset-scheduler.js");
const { yesterdayHCM } = await import("../packages/server/src/lib/time.js");

console.log(`Triggering manual daily reset (archiving ${yesterdayHCM()})...`);
triggerManualReset();
console.log("Done. Check the History page for yesterday's songs.");
process.exit(0);
