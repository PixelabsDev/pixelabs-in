import { createFileRoute, Outlet, Link, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/admin")({
  beforeLoad: async () => {
    // Same network-failure tolerance as the _authenticated guard: a flaky
    // getUser() must not kick the admin out -- only an explicit server
    // rejection (401/403) or a genuinely missing session should.
    const { data: sessionData } = await supabase.auth.getSession();
    const localUser = sessionData.session?.user ?? null;
    const { data: u, error } = await supabase.auth.getUser();
    const status = (error as { status?: number } | null)?.status;
    const user = u.user ?? localUser;
    if (status === 401 || status === 403 || !user) throw redirect({ to: "/auth" });

    const roleQuery = () =>
      supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .eq("role", "admin")
        .maybeSingle();
    let { data } = await roleQuery();
    if (!data) {
      // One retry for flaky networks before fail-closing to home.
      await new Promise((r) => setTimeout(r, 1200));
      ({ data } = await roleQuery());
    }
    if (!data) throw redirect({ to: "/" });
  },
  component: AdminLayout,
});

function AdminLayout() {
  return (
    <div className="mx-auto max-w-6xl px-5 py-8">
      <header className="mb-6 flex flex-wrap items-center gap-4 border-b border-border pb-4">
        <h1 className="font-display text-2xl font-semibold">Admin</h1>
        <nav className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <Link to="/admin" activeOptions={{ exact: true }} activeProps={{ className: "text-foreground font-medium" }} className="text-muted-foreground hover:text-foreground">Overview</Link>
          <Link to="/admin/tickets" activeProps={{ className: "text-foreground font-medium" }} className="text-muted-foreground hover:text-foreground">Tickets</Link>
          <Link to="/admin/reports" activeProps={{ className: "text-foreground font-medium" }} className="text-muted-foreground hover:text-foreground">Reports</Link>
          <Link to="/admin/moderation" activeProps={{ className: "text-foreground font-medium" }} className="text-muted-foreground hover:text-foreground">Moderation</Link>
          <Link to="/admin/users" activeProps={{ className: "text-foreground font-medium" }} className="text-muted-foreground hover:text-foreground">Users</Link>
          <Link to="/admin/posts" activeProps={{ className: "text-foreground font-medium" }} className="text-muted-foreground hover:text-foreground">Posts</Link>
          <Link to="/admin/notes" activeProps={{ className: "text-foreground font-medium" }} className="text-muted-foreground hover:text-foreground">Notes</Link>
          <Link to="/admin/email" activeProps={{ className: "text-foreground font-medium" }} className="text-muted-foreground hover:text-foreground">Send email</Link>
          <Link to="/admin/inbox" activeProps={{ className: "text-foreground font-medium" }} className="text-muted-foreground hover:text-foreground">Gmail inbox</Link>
          <Link to="/admin/visitors" activeProps={{ className: "text-foreground font-medium" }} className="text-muted-foreground hover:text-foreground">Visitors</Link>

        </nav>
      </header>
      <Outlet />
    </div>
  );
}