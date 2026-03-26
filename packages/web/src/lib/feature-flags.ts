import type { FeatureFlag } from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

/**
 * Fetch all feature flags (admin only).
 */
export const fetchFeatureFlags = createServerFn({ method: "POST" }).handler(
  async (): Promise<FeatureFlag[]> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<FeatureFlag[]>("/admin/feature-flags/list", {
      session_id: sessionId,
    });
  },
);

const toggleFeatureFlagInputSchema = z.object({
  key: z.string().min(1),
  enabled: z.boolean(),
});

/**
 * Toggle a feature flag on or off (admin only).
 */
export const toggleFeatureFlag = createServerFn({ method: "POST" })
  .inputValidator(toggleFeatureFlagInputSchema)
  .handler(async ({ data }): Promise<FeatureFlag> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<FeatureFlag>("/admin/feature-flags/toggle", {
      session_id: sessionId,
      ...data,
    });
  });
