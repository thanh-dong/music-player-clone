import type { AuthUser } from "@music-player/shared";
import { OAUTH_STATE_MAX_AGE_SECONDS, SESSION_COOKIE_MAX_AGE_SECONDS } from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { deleteCookie, getCookie, setCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

export const getAuthUser = createServerFn().handler(async (): Promise<AuthUser | null> => {
  const sessionId = getCookie("session_id");

  if (!sessionId) {
    return null;
  }

  try {
    const user = await forwardToServer<AuthUser>("/auth/me", {
      session_id: sessionId,
    });
    return user;
  } catch {
    return null;
  }
});

export const initiateSlackOAuth = createServerFn().handler(async (): Promise<string> => {
  const state = crypto.randomUUID();

  setCookie("oauth_state", state, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge: OAUTH_STATE_MAX_AGE_SECONDS,
    path: "/",
  });

  const clientId = import.meta.env.VITE_SLACK_CLIENT_ID;
  const redirectUri = import.meta.env.VITE_SLACK_REDIRECT_URI;
  const teamId = import.meta.env.VITE_SLACK_TEAM_ID;

  if (!clientId || !redirectUri) {
    throw new Error("VITE_SLACK_CLIENT_ID and VITE_SLACK_REDIRECT_URI must be set");
  }

  const params = new URLSearchParams({
    client_id: clientId,
    user_scope: "identity.basic,identity.email,identity.avatar",
    redirect_uri: redirectUri,
    state,
    ...(teamId ? { team: teamId } : {}),
  });

  return `https://slack.com/oauth/v2/authorize?${params.toString()}`;
});

const exchangeSchema = z.object({ code: z.string(), state: z.string() });

export const exchangeOAuthCode = createServerFn()
  .inputValidator(exchangeSchema)
  .handler(async ({ data }): Promise<void> => {
    const storedState = getCookie("oauth_state");

    if (!storedState || data.state !== storedState) {
      throw new Error("Invalid OAuth state");
    }

    deleteCookie("oauth_state", { path: "/" });

    const { session_id } = await forwardToServer<{ session_id: string }>("/auth/exchange", {
      code: data.code,
    });

    setCookie("session_id", session_id, {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      maxAge: SESSION_COOKIE_MAX_AGE_SECONDS,
      path: "/",
    });
  });

export const logoutUser = createServerFn({ method: "POST" }).handler(async (): Promise<void> => {
  const sessionId = getCookie("session_id");

  if (sessionId) {
    try {
      await forwardToServer("/auth/logout", { session_id: sessionId });
    } catch {
      // Ignore errors — we still want to clear the cookie
    }
  }

  deleteCookie("session_id", { path: "/" });
});

// Dev-only login bypass for local development
export const devLogin = createServerFn().handler(async (): Promise<void> => {
  const { session_id } = await forwardToServer<{ session_id: string }>("/auth/dev-login", {});

  setCookie("session_id", session_id, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge: SESSION_COOKIE_MAX_AGE_SECONDS,
    path: "/",
  });
});
