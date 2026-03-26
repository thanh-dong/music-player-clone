import type { QueryClient } from "@tanstack/react-query";

const BATCH_DELAY_MS = 150;

let pendingKeys: string[][] = [];
let batchTimer: ReturnType<typeof setTimeout> | null = null;
let boundClient: QueryClient | null = null;

function flush(): void {
  batchTimer = null;
  const client = boundClient;
  if (!client || pendingKeys.length === 0) return;

  // Deduplicate by serialized key
  const seen = new Set<string>();
  const unique: string[][] = [];
  for (const key of pendingKeys) {
    const serialized = JSON.stringify(key);
    if (!seen.has(serialized)) {
      seen.add(serialized);
      unique.push(key);
    }
  }
  pendingKeys = [];

  for (const queryKey of unique) {
    client.invalidateQueries({ queryKey });
  }
}

/**
 * Queue a query key for invalidation. Keys are deduplicated and flushed
 * together after a short delay, so rapid socket events don't trigger
 * separate refetch rounds that hammer the Node SSR server.
 */
export function batchInvalidate(client: QueryClient, queryKey: string[]): void {
  boundClient = client;
  pendingKeys.push(queryKey);
  if (!batchTimer) {
    batchTimer = setTimeout(flush, BATCH_DELAY_MS);
  }
}
