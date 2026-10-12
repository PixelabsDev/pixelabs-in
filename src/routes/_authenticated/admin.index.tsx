import { createFileRoute, redirect } from "@tanstack/react-router";

// The admin section now consists of a single page (Moderation), so the
// /admin index simply forwards there instead of rendering an overview.
export const Route = createFileRoute("/_authenticated/admin/")({
  beforeLoad: () => {
    throw redirect({ to: "/admin/moderation" });
  },
});
