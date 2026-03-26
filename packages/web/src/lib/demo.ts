import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { forwardToServer } from "./internal-api.js";

export const startDemo = createServerFn({ method: "POST" }).handler(
  async (): Promise<{ is_demo: boolean }> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<{ is_demo: boolean }>("/demo/start", {
      session_id: sessionId,
    });
  },
);

export const stopDemo = createServerFn({ method: "POST" }).handler(
  async (): Promise<{ is_demo: boolean }> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<{ is_demo: boolean }>("/demo/stop", {
      session_id: sessionId,
    });
  },
);
