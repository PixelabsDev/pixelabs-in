import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    // getUser() returns a null user on ANY failure — including a plain
    // network error. Treating that as "signed out" bounced freshly signed-in
    // users (notably admins landing on /admin right after OTP) straight back
    // to /auth on flaky mobile networks, which is why one account "wouldn't
    // stay signed in" while another (public home, no guard) worked fine.
    // So: fall back to the local session when the server check cannot be
    // reached, and only redirect when the server EXPLICITLY rejects the
    // session (401/403) or there is no session at all.
    const { data: sessionData } = await supabase.auth.getSession();
    const localUser = sessionData.session?.user ?? null;
    const { data, error } = await supabase.auth.getUser();
    const status = (error as { status?: number } | null)?.status;
    const serverRejected = status === 401 || status === 403;
    if (serverRejected || (!data.user && !localUser)) {
      throw redirect({ to: "/auth", search: { redirect: location.href } });
    }
    return { user: data.user ?? localUser };
  },
  component: () => <Outlet />,
});
