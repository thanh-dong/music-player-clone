import type { ListenerInfo } from "@music-player/shared";
import { z } from "zod";

const MAX_DISPLAY_NAME_LENGTH = 80;
const MAX_SLACK_ID_LENGTH = 64;
const GUEST_SLACK_ID_PATTERN = /^guest_[A-Za-z0-9_-]{4,32}$/;

const listenerInfoSchema = z.object({
  slack_id: z.string().trim().min(1).max(MAX_SLACK_ID_LENGTH),
  display_name: z.string().trim().min(1).max(MAX_DISPLAY_NAME_LENGTH),
  avatar_url: z.string().trim().url().max(2048).nullable(),
});

export function parseSessionIdFromCookieHeader(cookieHeader: string | undefined): string | null {
  if (!cookieHeader) return null;

  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (!trimmed.startsWith("session_id=")) continue;
    const value = trimmed.slice("session_id=".length).trim();
    if (!value) return null;
    return decodeURIComponent(value);
  }

  return null;
}

function isAllowedGuestAvatarUrl(urlValue: string | null): boolean {
  if (!urlValue) return false;

  try {
    const parsed = new URL(urlValue);
    if (parsed.protocol !== "https:") return false;
    if (parsed.hostname !== "api.dicebear.com") return false;
    return parsed.pathname.startsWith("/9.x/thumbs/svg");
  } catch {
    return false;
  }
}

/**
 * Resolve client-provided listener identity into a safe server-side identity.
 * - Authenticated socket: caller should pass authenticated user and client payload is ignored.
 * - Guest socket: accepts only strict guest IDs and DiceBear avatars.
 */
export function resolveListenerIdentity(
  raw: unknown,
  authenticatedUser: ListenerInfo | null,
): ListenerInfo | null {
  if (authenticatedUser) {
    return authenticatedUser;
  }

  const parsed = listenerInfoSchema.safeParse(raw);
  if (!parsed.success) return null;

  const { slack_id, display_name, avatar_url } = parsed.data;
  if (!GUEST_SLACK_ID_PATTERN.test(slack_id)) {
    return null;
  }

  return {
    slack_id,
    display_name,
    avatar_url: isAllowedGuestAvatarUrl(avatar_url) ? avatar_url : null,
  };
}
