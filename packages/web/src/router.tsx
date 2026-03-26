import { createRouter } from "@tanstack/react-router";
import type { RouterContext } from "./routes/__root.js";
import { routeTree } from "./routeTree.gen.js";

type AppRouter = ReturnType<typeof createRouter<typeof routeTree>>;

export function getRouter(): AppRouter {
  const router = createRouter({
    routeTree,
    scrollRestoration: true,
    context: {
      user: null,
    } satisfies RouterContext,
  });

  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
