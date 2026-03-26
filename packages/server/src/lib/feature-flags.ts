import db from "./db.js";

/**
 * Returns whether a feature flag is enabled.
 * Defaults to `true` if the key does not exist in the table (safe default = on).
 */
export function isFeatureEnabled(key: string): boolean {
  const row = db.prepare("SELECT enabled FROM feature_flags WHERE key = ?1").get(key) as {
    enabled: number;
  } | null;
  if (row === null) return true;
  return row.enabled === 1;
}
