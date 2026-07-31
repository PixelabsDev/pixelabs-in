import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const PRO_PLAN = {
  code: "pixelabs_pro_monthly",
  name: "Pixelabs Pro",
  price: "₹199",
  interval: "month",
  perks: [
    "Pro badge on your profile",
    "Priority support replies",
    "Higher upload and posting limits",
    "Early access to new features",
  ],
} as const;

export type MySubscription = {
  status: string;
  planCode: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  isPro: boolean;
} | null;

export const getMySubscription = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MySubscription> => {
    const { data } = await context.supabase
      .from("subscriptions")
      .select("status, plan_code, current_period_end, cancel_at_period_end")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!data) return null;
    const active =
      ["active", "authenticated"].includes(data.status) &&
      (!data.current_period_end || new Date(data.current_period_end) > new Date());
    return {
      status: data.status,
      planCode: data.plan_code,
      currentPeriodEnd: data.current_period_end,
      cancelAtPeriodEnd: data.cancel_at_period_end,
      isPro: active,
    };
  });

/** Creates a Razorpay subscription and returns what the browser checkout needs. */
export const startProSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { createRemoteSubscription, razorpayKeyId } = await import("./razorpay.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const remote = await createRemoteSubscription({ notes: { user_id: context.userId } });

    const { error } = await supabaseAdmin.from("subscriptions").insert({
      user_id: context.userId,
      provider: "razorpay",
      provider_subscription_id: remote.id,
      plan_code: PRO_PLAN.code,
      status: remote.status,
    });
    if (error) throw error;

    return { subscriptionId: remote.id, keyId: razorpayKeyId(), shortUrl: remote.short_url ?? null };
  });

export const cancelProSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: row } = await context.supabase
      .from("subscriptions")
      .select("id, provider_subscription_id")
      .eq("user_id", context.userId)
      .not("provider_subscription_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!row?.provider_subscription_id) throw new Error("No active subscription found.");

    const { cancelRemoteSubscription } = await import("./razorpay.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const remote = await cancelRemoteSubscription(row.provider_subscription_id, true);

    await supabaseAdmin
      .from("subscriptions")
      .update({ status: remote.status, cancel_at_period_end: true })
      .eq("id", row.id);

    return { ok: true };
  });
