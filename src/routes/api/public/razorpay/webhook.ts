import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/razorpay/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const raw = await request.text();
        const { verifyWebhookSignature } = await import("@/lib/razorpay.server");
        if (!verifyWebhookSignature(raw, request.headers.get("x-razorpay-signature"))) {
          return new Response("Invalid signature", { status: 401 });
        }

        let event: {
          event?: string;
          payload?: { subscription?: { entity?: { id?: string; status?: string; current_end?: number | null } } };
        };
        try {
          event = JSON.parse(raw);
        } catch {
          return new Response("Bad payload", { status: 400 });
        }

        const entity = event.payload?.subscription?.entity;
        const eventType = event.event ?? "unknown";
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        await supabaseAdmin.from("subscription_events").insert({
          provider: "razorpay",
          event_id: request.headers.get("x-razorpay-event-id"),
          event_type: eventType,
          payload: event as unknown as Record<string, unknown>,
        });

        if (entity?.id) {
          const periodEnd = entity.current_end ? new Date(entity.current_end * 1000).toISOString() : null;
          await supabaseAdmin
            .from("subscriptions")
            .update({
              status: entity.status ?? "unknown",
              current_period_end: periodEnd,
              cancel_at_period_end: eventType === "subscription.cancelled" ? true : undefined,
            })
            .eq("provider_subscription_id", entity.id);
        }

        return new Response("ok");
      },
    },
  },
});
