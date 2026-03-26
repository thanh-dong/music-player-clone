import { createFileRoute, redirect } from "@tanstack/react-router";
import { exchangeOAuthCode } from "../../lib/auth.js";

export const Route = createFileRoute("/auth/callback")({
  beforeLoad: async ({ location }) => {
    const search = location.search as unknown as Record<string, string | undefined>;
    const code = search.code;
    const state = search.state;

    if (!code || !state) {
      throw redirect({ to: "/login", search: { error: "auth_failed" }, statusCode: 302 });
    }

    try {
      await exchangeOAuthCode({ data: { code, state } });
    } catch (err) {
      console.error("[auth/callback] exchangeOAuthCode failed:", err);
      const isNetworkError =
        err instanceof TypeError && err.message.toLowerCase().includes("fetch");
      const errorCode = isNetworkError ? "network_error" : "auth_failed";
      throw redirect({ to: "/login", search: { error: errorCode }, statusCode: 302 });
    }

    throw redirect({ to: "/", replace: true, statusCode: 302 });
  },
});
