import type { FeatureRequest, FeatureRequestStatus } from "@music-player/shared";
import { FEATURE_REQUEST_DESCRIPTION_MAX, FEATURE_REQUEST_TITLE_MAX } from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

export const listFeatureRequests = createServerFn({ method: "POST" }).handler(
  async (): Promise<FeatureRequest[]> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<FeatureRequest[]>("/feature-requests/list", {
      session_id: sessionId,
    });
  },
);

const getInputSchema = z.object({
  id: z.number().int().positive(),
});

export const getFeatureRequest = createServerFn({ method: "POST" })
  .inputValidator(getInputSchema)
  .handler(async ({ data }): Promise<FeatureRequest> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<FeatureRequest>("/feature-requests/get", {
      session_id: sessionId,
      id: data.id,
    });
  });

const createInputSchema = z.object({
  title: z.string().min(1).max(FEATURE_REQUEST_TITLE_MAX),
  description: z.string().min(1).max(FEATURE_REQUEST_DESCRIPTION_MAX),
});

export const createFeatureRequest = createServerFn({ method: "POST" })
  .inputValidator(createInputSchema)
  .handler(async ({ data }): Promise<FeatureRequest> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<FeatureRequest>("/feature-requests/create", {
      session_id: sessionId,
      title: data.title,
      description: data.description,
    });
  });

const voteInputSchema = z.object({
  request_id: z.number().int().positive(),
});

export const toggleFeatureRequestVote = createServerFn({ method: "POST" })
  .inputValidator(voteInputSchema)
  .handler(async ({ data }): Promise<{ voted: boolean; vote_count: number }> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<{ voted: boolean; vote_count: number }>("/feature-requests/vote", {
      session_id: sessionId,
      request_id: data.request_id,
    });
  });

const updateInputSchema = z.object({
  id: z.number().int().positive(),
  title: z.string().min(1).max(FEATURE_REQUEST_TITLE_MAX),
  description: z.string().min(1).max(FEATURE_REQUEST_DESCRIPTION_MAX),
});

export const updateFeatureRequest = createServerFn({ method: "POST" })
  .inputValidator(updateInputSchema)
  .handler(async ({ data }): Promise<{ id: number }> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<{ id: number }>("/feature-requests/update", {
      session_id: sessionId,
      id: data.id,
      title: data.title,
      description: data.description,
    });
  });

const deleteInputSchema = z.object({
  id: z.number().int().positive(),
});

export const deleteFeatureRequest = createServerFn({ method: "POST" })
  .inputValidator(deleteInputSchema)
  .handler(async ({ data }): Promise<{ id: number }> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<{ id: number }>("/feature-requests/delete", {
      session_id: sessionId,
      id: data.id,
    });
  });

const setStatusInputSchema = z.object({
  id: z.number().int().positive(),
  status: z.enum(["open", "in_progress", "done", "declined"] as const),
});

export const setFeatureRequestStatus = createServerFn({ method: "POST" })
  .inputValidator(setStatusInputSchema)
  .handler(async ({ data }): Promise<{ id: number; status: FeatureRequestStatus }> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<{ id: number; status: FeatureRequestStatus }>(
      "/feature-requests/set-status",
      { session_id: sessionId, id: data.id, status: data.status },
    );
  });
