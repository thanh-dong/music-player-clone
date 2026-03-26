import { createFileRoute, redirect } from "@tanstack/react-router";
import { initiateSlackOAuth } from "../../lib/auth.js";

export const Route = createFileRoute("/auth/slack")({
  beforeLoad: async () => {
    const slackUrl = await initiateSlackOAuth();
    throw redirect({ href: slackUrl, statusCode: 302 });
  },
});
