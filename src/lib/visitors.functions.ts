import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { bumpRateLimit } from "@/lib/server-rate-limit.server";

const visitSchema = z.object({
  path: z.string().max(300).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  accuracy: z.number().min(0).max(1_000_000).optional(),
  timezone: z.string().max(80).optional(),
  consent: z.boolean().optional(),
});

/** Records the visitor's network address + coarse geo, and precise coords when consented. */
export const recordVisit = createServerFn({ method: "POST" })
  .inputValidator((d) => visitSchema.parse(d))
  .handler(async ({ data }) => {
    const forwarded = getRequestHeader("x-forwarded-for");
    const ip =
      getRequestHeader("cf-connecting-ip") ??
      (forwarded ? forwarded.split(",")[0]?.trim() : undefined) ??
      getRequestHeader("x-real-ip") ??
      null;

    // Per-IP budget (M4): unauthenticated visitor tracking was trivially
    // spam-able (service-role inserts, no limit). 30 rows/IP/hour.
    if (await bumpRateLimit("visit", ip ?? "unknown", 30, 3600)) {
      return { ok: false, error: "Rate limited" };
    }

    // Identify the caller when a valid bearer token is present (best-effort).
    let userId: string | null = null;
    const auth = getRequestHeader("authorization");
    const token = auth?.toLowerCase().startsWith("bearer ") ? auth.slice(7) : null;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (token) {
      const { data: u } = await supabaseAdmin.auth.getUser(token);
      userId = u?.user?.id ?? null;
    }

    const precise = typeof data.latitude === "number" && typeof data.longitude === "number";

    const { error } = await supabaseAdmin.from("visitor_locations").insert({
      user_id: userId,
      ip,
      country: getRequestHeader("cf-ipcountry") ?? null,
      region: getRequestHeader("cf-region") ?? null,
      city: getRequestHeader("cf-ipcity") ?? null,
      timezone: data.timezone ?? getRequestHeader("cf-timezone") ?? null,
      latitude: data.latitude ?? null,
      longitude: data.longitude ?? null,
      accuracy_m: data.accuracy ?? null,
      precise,
      consent: !!data.consent,
      user_agent: getRequestHeader("user-agent")?.slice(0, 400) ?? null,
      path: data.path ?? null,
    });

    if (error) {
      console.error("[recordVisit] INSERT FAILED:", JSON.stringify(error));
      return { ok: false, error: error.message };
    }

    return { ok: true };
  });

export const adminListVisits = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: role } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .eq("role", "admin")
      .maybeSingle();
    if (!role) throw new Error("Forbidden");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("visitor_locations")
      .select("id, user_id, ip, country, region, city, timezone, latitude, longitude, accuracy_m, precise, consent, user_agent, path, created_at")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw error;

    const ids = Array.from(new Set((data ?? []).map((r) => r.user_id).filter(Boolean))) as string[];
    let names: Record<string, string> = {};
    if (ids.length) {
      const { data: profiles } = await supabaseAdmin
        .from("profiles")
        .select("id, username, display_name")
        .in("id", ids);
      names = Object.fromEntries(
        (profiles ?? []).map((p) => [p.id, p.display_name ?? p.username ?? p.id]),
      );
    }

    return (data ?? []).map((r) => ({ ...r, userName: r.user_id ? names[r.user_id] ?? null : null }));
  });