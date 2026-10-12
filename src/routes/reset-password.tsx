import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Reset password — Pixelabs.in" },
      {
        name: "description",
        content:
          "Set a new password for your Pixelabs.in account. Open this page from the reset link sent to your email.",
      },
      { property: "og:title", content: "Reset password — Pixelabs.in" },
      { property: "og:description", content: "Set a new password for your Pixelabs.in account." },
      { property: "og:url", content: "https://www.pixelabs.in/reset-password" },
      { name: "robots", content: "noindex,follow" },
    ],
    links: [{ rel: "canonical", href: "https://www.pixelabs.in/reset-password" }],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Supabase places the recovery token in the URL hash and auto-creates a
    // temporary session. Wait for it to land before allowing the form submit.
    const sub = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN") setReady(true);
      // The recovery session can be wiped after it was established (the
      // email link opened again elsewhere, or an exchange race) — reflect
      // that in the UI instead of leaving an enabled form that errors on
      // submit with a cryptic "Auth session missing!".
      if (event === "SIGNED_OUT") setReady(false);
    });
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) setReady(true);
    });
    return () => sub.data.subscription.unsubscribe();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) return toast.error("Password must be at least 8 characters");
    if (password !== confirm) return toast.error("Passwords do not match");
    setBusy(true);
    try {
      // The recovery session can drop between landing and submit (link
      // re-opened in another app/browser, or the token exchange settling).
      // Verify it still exists first, with one short re-check to let a late
      // exchange finish — and give a real, actionable message instead of
      // the raw "Auth session missing!" from the SDK.
      let { data } = await supabase.auth.getSession();
      if (!data.session) {
        await new Promise((r) => setTimeout(r, 1500));
        ({ data } = await supabase.auth.getSession());
      }
      if (!data.session) {
        setReady(false);
        toast.error(
          "Your reset link session expired. Open the reset email link again, or request a new reset email.",
        );
        return;
      }
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      toast.success("Password updated. You're signed in.");
      navigate({ to: "/", replace: true });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not update password");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex max-w-md flex-col px-5 py-16">
      <Link to="/auth" className="text-xs text-muted-foreground hover:text-foreground">
        ← Back to sign in
      </Link>
      <div className="mt-6">
        <h1 className="font-display text-3xl font-semibold tracking-tight">Set a new password</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {ready
            ? "Choose a new password for your account."
            : "Open this page from the reset link in your email."}
        </p>
      </div>

      <form onSubmit={submit} className="mt-8 space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="password">New password</Label>
          <Input
            id="password"
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            disabled={!ready}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="confirm">Confirm password</Label>
          <Input
            id="confirm"
            type="password"
            required
            minLength={8}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="••••••••"
            disabled={!ready}
          />
        </div>
        <Button type="submit" disabled={busy || !ready} className="h-11 w-full rounded-full">
          {busy ? "Updating…" : "Update password"}
        </Button>
      </form>
    </main>
  );
}
