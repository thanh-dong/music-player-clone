import { createFileRoute, redirect } from "@tanstack/react-router";
import { devLogin } from "../../lib/auth.js";

export const Route = createFileRoute("/auth/dev-login")({
  beforeLoad: async () => {
    try {
      await devLogin();
    } catch (err) {
      console.error("[auth/dev-login] failed:", err);
      throw redirect({ to: "/login", statusCode: 302 });
    }

    throw redirect({ to: "/", replace: true, statusCode: 302 });
  },
});
