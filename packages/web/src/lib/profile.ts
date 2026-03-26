import type { AliasUpdateResult } from "@music-player/shared";
import { ALIAS_MAX_LENGTH, ALIAS_MIN_LENGTH } from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

const updateAliasInputSchema = z.object({
  alias_name: z
    .string()
    .transform((value) => value.trim())
    .refine(
      (value) =>
        value.length === 0 ||
        (value.length >= ALIAS_MIN_LENGTH && value.length <= ALIAS_MAX_LENGTH),
      {
        message: `Alias must be ${ALIAS_MIN_LENGTH}-${ALIAS_MAX_LENGTH} characters or empty to clear`,
      },
    ),
  avatar_style: z.string().nullable(),
  avatar_seed: z.string().nullable(),
});

export const updateAlias = createServerFn({ method: "POST" })
  .inputValidator(updateAliasInputSchema)
  .handler(async ({ data }): Promise<AliasUpdateResult> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");

    return forwardToServer<AliasUpdateResult>("/profile/alias", {
      session_id: sessionId,
      alias_name: data.alias_name,
      avatar_style: data.avatar_style,
      avatar_seed: data.avatar_seed,
    });
  });
