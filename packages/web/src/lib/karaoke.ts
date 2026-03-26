import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

const sessionSchema = z.object({});

/**
 * Enable karaoke mode (admin only).
 * Server broadcasts karaoke:enabled via Socket.IO.
 * The video pipeline starts asynchronously; video:ready is emitted when prebuffer completes.
 */
export const enableKaraokeMode = createServerFn({ method: "POST" })
  .inputValidator(sessionSchema)
  .handler(async (): Promise<void> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    await forwardToServer<void>("/admin/karaoke/enable", { session_id: sessionId });
  });

/**
 * Disable karaoke mode (admin only).
 * Server broadcasts karaoke:disabled and closes all video stream connections.
 */
export const disableKaraokeMode = createServerFn({ method: "POST" })
  .inputValidator(sessionSchema)
  .handler(async (): Promise<void> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    await forwardToServer<void>("/admin/karaoke/disable", { session_id: sessionId });
  });
