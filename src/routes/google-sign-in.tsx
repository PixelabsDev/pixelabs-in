import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { finishBrandedGoogle } from "@/integrations/supabase/googleOAuth";

export const Route = createFileRoute("/google-sign-in")({
  head: () => ({
    meta: [
      { name: "robots", content: "noindex" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: GoogleSignIn,
});

function GoogleSignIn() {
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void finishBrandedGoogle();
  }, []);
  return (
    <p role="status" className="p-6 text-center">
      Completing Google sign-in…
    </p>
  );
}
