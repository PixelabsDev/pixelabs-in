import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/shell/AppShell";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/useAuth";
import {
  PRO_PLAN,
  getMySubscription,
  startProSubscription,
  cancelProSubscription,
} from "@/lib/subscriptions.functions";

export const Route = createFileRoute("/pro")({
  head: () => ({
    meta: [
      { title: "Pixelabs Pro — Monthly membership" },
      {
        name: "description",
        content: "Support Pixelabs.in with a ₹199/month membership and unlock a Pro badge, priority support and higher limits.",
      },
      { property: "og:title", content: "Pixelabs Pro — Monthly membership" },
      { property: "og:description", content: "₹199/month membership for Pixelabs.in readers and writers." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ProPage,
});

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

function loadCheckoutScript(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const el = document.createElement("script");
    el.src = "https://checkout.razorpay.com/v1/checkout.js";
    el.onload = () => resolve();
    el.onerror = () => reject(new Error("Couldn't load the payment window."));
    document.body.appendChild(el);
  });
}

function ProPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);

  const fetchSub = useServerFn(getMySubscription);
  const startSub = useServerFn(startProSubscription);
  const cancelSub = useServerFn(cancelProSubscription);

  const { data: sub } = useQuery({
    queryKey: ["subscription", user?.id],
    queryFn: () => fetchSub(),
    enabled: !!user,
  });

  async function subscribe() {
    setBusy(true);
    try {
      await loadCheckoutScript();
      const { subscriptionId, keyId } = await startSub();
      const rzp = new window.Razorpay!({
        key: keyId,
        subscription_id: subscriptionId,
        name: "Pixelabs.in",
        description: `${PRO_PLAN.name} — ${PRO_PLAN.price}/${PRO_PLAN.interval}`,
        prefill: { email: user?.email ?? "" },
        theme: { color: "#0f172a" },
        handler: async () => {
          toast.success("Payment received — your membership is being activated.");
          await queryClient.invalidateQueries({ queryKey: ["subscription"] });
        },
      });
      rzp.open();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't start checkout");
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    setBusy(true);
    try {
      await cancelSub();
      toast.success("Membership will end after the current billing cycle.");
      await queryClient.invalidateQueries({ queryKey: ["subscription"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't cancel");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-lg">
        <header className="mb-6">
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <Sparkles className="h-5 w-5 text-primary" /> {PRO_PLAN.name}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            A monthly membership that keeps Pixelabs.in independent and ad-free.
          </p>
        </header>

        <section className="rounded-2xl border border-border bg-card p-6">
          <p className="text-3xl font-semibold">
            {PRO_PLAN.price}
            <span className="text-base font-normal text-muted-foreground">/{PRO_PLAN.interval}</span>
          </p>
          <ul className="mt-5 space-y-2.5">
            {PRO_PLAN.perks.map((perk) => (
              <li key={perk} className="flex items-start gap-2 text-sm">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span>{perk}</span>
              </li>
            ))}
          </ul>

          <div className="mt-6">
            {!user ? (
              <Button asChild className="w-full rounded-xl">
                <Link to="/auth">Sign in to subscribe</Link>
              </Button>
            ) : sub?.isPro ? (
              <div className="space-y-3">
                <p className="rounded-xl bg-secondary p-3 text-sm">
                  You're a Pro member.
                  {sub.currentPeriodEnd
                    ? ` ${sub.cancelAtPeriodEnd ? "Access ends" : "Renews"} on ${new Date(sub.currentPeriodEnd).toLocaleDateString()}.`
                    : ""}
                </p>
                {!sub.cancelAtPeriodEnd && (
                  <Button variant="outline" className="w-full rounded-xl" disabled={busy} onClick={cancel}>
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Cancel membership"}
                  </Button>
                )}
              </div>
            ) : (
              <Button className="w-full rounded-xl" disabled={busy} onClick={subscribe}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : `Subscribe — ${PRO_PLAN.price}/month`}
              </Button>
            )}
          </div>

          <p className="mt-4 text-xs text-muted-foreground">
            Payments are processed securely by Razorpay (UPI, cards, netbanking). Cancel anytime — access continues
            until the end of the paid month.
          </p>
        </section>
      </div>
    </AppShell>
  );
}
