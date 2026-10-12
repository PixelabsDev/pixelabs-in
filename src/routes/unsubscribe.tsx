import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";

const search = z.object({ token: z.string().optional() });

export const Route = createFileRoute("/unsubscribe")({
  validateSearch: search,
  head: () => ({
    meta: [{ title: "Unsubscribe — Pixelabs.in" }, { name: "robots", content: "noindex,follow" }],
  }),
  component: Unsubscribe,
});

function Unsubscribe() {
  const { token } = Route.useSearch();
  const [state, setState] = useState<
    "checking" | "valid" | "already" | "invalid" | "done" | "error"
  >("checking");
  const [email, setEmail] = useState<string>("");

  useEffect(() => {
    if (!token) {
      setState("invalid");
      return;
    }
    fetch(`/email/unsubscribe?token=${encodeURIComponent(token)}`)
      .then(async (r) => {
        const json = await r.json().catch(() => ({}));
        if (!r.ok) {
          setState("invalid");
          return;
        }
        if (json.alreadyUnsubscribed) {
          setState("already");
          setEmail(json.email ?? "");
          return;
        }
        setEmail(json.email ?? "");
        setState("valid");
      })
      .catch(() => setState("invalid"));
  }, [token]);

  async function confirm() {
    setState("checking");
    try {
      const r = await fetch("/email/unsubscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token }),
      });
      if (!r.ok) throw new Error();
      setState("done");
    } catch {
      setState("error");
    }
  }

  return (
    <main className="mx-auto max-w-md px-5 py-16 text-center">
      <h1 className="font-display text-3xl font-semibold">Unsubscribe</h1>
      {state === "checking" && (
        <p className="mt-4 text-sm text-muted-foreground">Checking your link…</p>
      )}
      {state === "invalid" && (
        <p className="mt-4 text-sm text-destructive">This link is invalid or expired.</p>
      )}
      {state === "already" && (
        <p className="mt-4 text-sm text-muted-foreground">
          {email ? <>{email} is</> : "You are"} already unsubscribed.
        </p>
      )}
      {state === "valid" && (
        <>
          <p className="mt-4 text-sm text-muted-foreground">
            Unsubscribe{" "}
            {email ? <strong className="text-foreground">{email}</strong> : "this email"} from
            Pixelabs notifications?
          </p>
          <Button className="mt-6" onClick={confirm}>
            Confirm unsubscribe
          </Button>
        </>
      )}
      {state === "done" && (
        <p className="mt-4 text-sm">Done — you won't receive these emails anymore.</p>
      )}
      {state === "error" && (
        <p className="mt-4 text-sm text-destructive">Something went wrong. Please try again.</p>
      )}
    </main>
  );
}
