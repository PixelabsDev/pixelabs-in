import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/auth/callback")({
  component: AuthCallbackPage,
});

function AuthCallbackPage() {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handleCallback = async () => {
      try {
        const url = new URL(window.location.href);
        const code = url.searchParams.get("code");

        if (code) {
          const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
          if (exchangeError) {
            console.error("[AUTH CALLBACK] exchangeCodeForSession error:", exchangeError);
            setError(exchangeError.message);
            setTimeout(() => navigate({ to: "/auth" }), 3000);
            return;
          }
        }

        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session) {
          navigate({ to: "/auth", replace: true });
          return;
        }

        const { data: userData } = await supabase.auth.getUser();
        const user = userData.user;
        if (user) {
          const { data } = await supabase
            .from("user_roles")
            .select("role")
            .eq("user_id", user.id)
            .eq("role", "admin")
            .maybeSingle();

          if (data) {
            navigate({ to: "/admin", replace: true });
            return;
          }
        }
        navigate({ to: "/", replace: true });
      } catch (err: unknown) {
        console.error("[AUTH CALLBACK] Unexpected error:", err);
        setError(err instanceof Error ? err.message : "Authentication failed");
        setTimeout(() => navigate({ to: "/auth" }), 3000);
      }
    };
    handleCallback();
  }, [navigate]);

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-center">
          <p className="text-lg font-semibold text-red-600">Authentication failed</p>
          <p className="mt-2 text-sm text-muted-foreground">{error}</p>
          <p className="mt-4 text-xs text-muted-foreground">Redirecting to sign in…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="text-center">
        <p className="text-lg font-semibold">Completing sign in…</p>
        <p className="mt-2 text-sm text-muted-foreground">Please wait while we redirect you.</p>
      </div>
    </div>
  );
}
