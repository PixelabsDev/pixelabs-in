import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const savePushSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        endpoint: z.string().url().max(1000),
        p256dh: z.string().min(10).max(300),
        auth: z.string().min(5).max(300),
        userAgent: z.string().max(500).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("push_subscriptions").upsert(
      {
        user_id: context.userId,
        endpoint: data.endpoint,
        p256dh: data.p256dh,
        auth: data.auth,
        user_agent: data.userAgent ?? null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "endpoint" },
    );
    if (error) throw error;
    return { ok: true };
  });

export const removePushSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ endpoint: z.string().url().max(1000) }).parse(d))
  .handler(async ({ data, context }) => {
    await context.supabase
      .from("push_subscriptions")
      .delete()
      .eq("endpoint", data.endpoint)
      .eq("user_id", context.userId);
    return { ok: true };
  });

/** Sends a test notification to the caller's own registered devices. */
export const sendTestPush = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        title: z.string().max(120).optional(),
        body: z.string().max(300).optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { data: subs, error } = await context.supabase
      .from("push_subscriptions")
      .select("endpoint, p256dh, auth")
      .eq("user_id", context.userId);
    if (error) throw error;
    if (!subs?.length) {
      return { sent: 0, failed: 0, message: "No device registered. Enable notifications first." };
    }

    const { sendWebPush } = await import("./push.server");
    const results = await Promise.all(
      subs.map((s: { endpoint: string; p256dh: string; auth: string }) =>
        sendWebPush(s, {
          title: data.title || "Pixelabs.in test notification",
          body: data.body || "Push notifications are working correctly.",
          url: "/notifications",
          tag: "pixelabs-test",
        }),
      ),
    );

    const expired = results
      .map((r, i) => (r.expired ? subs[i].endpoint : null))
      .filter(Boolean) as string[];
    if (expired.length) {
      await context.supabase.from("push_subscriptions").delete().in("endpoint", expired);
    }

    const sent = results.filter((r) => r.ok).length;
    const firstError = results.find((r) => !r.ok)?.error;
    return {
      sent,
      failed: results.length - sent,
      message: sent
        ? `Test notification sent to ${sent} device(s).`
        : `Failed: ${firstError ?? "unknown error"}`,
    };
  });
