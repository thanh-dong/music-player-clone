import { createFileRoute, redirect } from "@tanstack/react-router";
import { RouteErrorFallback } from "../../../components/RouteErrorFallback.js";
import { requireAdmin } from "../../../lib/admin.js";

export const Route = createFileRoute("/_app/admin/")({
  errorComponent: RouteErrorFallback,
  beforeLoad: async ({ context }) => {
    if (!context.user?.is_admin) {
      throw redirect({ to: "/" });
    }

    const result = await requireAdmin();

    if (!result) {
      throw redirect({ to: "/" });
    }
  },
  loader: () => {
    throw redirect({ to: "/admin/users" as string });
  },
  component: AdminIndexPage,
});

function AdminIndexPage() {
  return null;
}
