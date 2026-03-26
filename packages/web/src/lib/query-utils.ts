import type { QueryClient } from "@tanstack/react-query";

/** Poll TanStack Query's `isFetching()` until all in-flight queries complete. */
export function waitForRefetch(queryClient: QueryClient): Promise<void> {
  return new Promise((resolve) => {
    if (queryClient.isFetching() === 0) {
      resolve();
      return;
    }
    const interval = setInterval(() => {
      if (queryClient.isFetching() === 0) {
        clearInterval(interval);
        resolve();
      }
    }, 50);
    setTimeout(() => {
      clearInterval(interval);
      resolve();
    }, 5000);
  });
}
