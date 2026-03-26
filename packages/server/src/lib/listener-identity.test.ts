import { describe, expect, it } from "bun:test";
import type { ListenerInfo } from "@music-player/shared";
import { parseSessionIdFromCookieHeader, resolveListenerIdentity } from "./listener-identity.js";

describe("parseSessionIdFromCookieHeader", () => {
  it("returns null when header missing", () => {
    expect(parseSessionIdFromCookieHeader(undefined)).toBeNull();
  });

  it("extracts session_id from cookie header", () => {
    const header = "foo=bar; session_id=sess-123; theme=dark";
    expect(parseSessionIdFromCookieHeader(header)).toBe("sess-123");
  });
});

describe("resolveListenerIdentity", () => {
  it("prefers authenticated identity over payload", () => {
    const authenticated: ListenerInfo = {
      slack_id: "U123",
      display_name: "Alice",
      avatar_url: "https://example.com/alice.png",
    };

    const resolved = resolveListenerIdentity(
      {
        slack_id: "guest_fake",
        display_name: "Spoof",
        avatar_url: null,
      },
      authenticated,
    );

    expect(resolved).toEqual(authenticated);
  });

  it("rejects non-guest payloads for unauthenticated sockets", () => {
    const resolved = resolveListenerIdentity(
      {
        slack_id: "U123456",
        display_name: "Spoof",
        avatar_url: null,
      },
      null,
    );

    expect(resolved).toBeNull();
  });

  it("accepts strict guest payload and sanitizes avatar host", () => {
    const resolved = resolveListenerIdentity(
      {
        slack_id: "guest_abcd1234",
        display_name: "Guest Racer",
        avatar_url: "https://evil.example/avatar.svg",
      },
      null,
    );

    expect(resolved).toEqual({
      slack_id: "guest_abcd1234",
      display_name: "Guest Racer",
      avatar_url: null,
    });
  });
});
