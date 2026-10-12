import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { verifyTurnstile } from "./turnstile.server";
import type { Database } from "@/integrations/supabase/types";

const CATEGORIES = ["question", "bug", "pulse", "data_deletion", "other"] as const;

function publicClient() {
  return createClient<Database>(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
}

// Public list of public tickets (anon-readable)
export const listPublicTickets = createServerFn({ method: "GET" }).handler(async () => {
  const supabase = publicClient();
  const { data, error } = await supabase
    .from("support_tickets")
    .select("id, title, category, status, created_at, updated_at, author_id")
    .eq("is_public", true)
    .in("category", ["question", "bug"])
    .order("updated_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return data ?? [];
});

// My tickets (authenticated)
export const listMyTickets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("support_tickets")
      .select("id, title, category, status, is_public, created_at, updated_at")
      .eq("author_id", context.userId)
      .order("updated_at", { ascending: false });
    if (error) throw error;
    return data ?? [];
  });

// Ticket detail — returns ticket + replies (RLS-enforced)
export const getTicket = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const supabase = publicClient();
    const { data: ticket } = await supabase
      .from("support_tickets")
      .select("id, title, body, category, status, is_public, author_id, created_at, updated_at")
      .eq("id", data.id)
      .maybeSingle();
    return ticket ?? null;
  });

// Authenticated ticket fetch (works for author / admin on private tickets too)
export const getMyTicket = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: ticket } = await context.supabase
      .from("support_tickets")
      .select("id, title, body, category, status, is_public, author_id, created_at, updated_at")
      .eq("id", data.id)
      .maybeSingle();
    if (!ticket) return null;
    const { data: replies } = await context.supabase
      .from("support_ticket_replies")
      .select("id, body, is_admin, author_id, created_at")
      .eq("ticket_id", data.id)
      .order("created_at", { ascending: true });
    return { ticket, replies: replies ?? [] };
  });

// Public ticket replies (anon-readable)
export const getPublicTicketReplies = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const supabase = publicClient();
    const { data: replies } = await supabase
      .from("support_ticket_replies")
      .select("id, body, is_admin, author_id, created_at")
      .eq("ticket_id", data.id)
      .order("created_at", { ascending: true });
    return replies ?? [];
  });

const newTicketSchema = z.object({
  category: z.enum(CATEGORIES),
  title: z.string().trim().min(3).max(200),
  body: z.string().trim().min(1).max(5000),
  isPublic: z.boolean().optional(),
  turnstileToken: z.string().min(1).max(4096),
});

export const createTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => newTicketSchema.parse(d))
  .handler(async ({ data, context }) => {
    await verifyTurnstile(data.turnstileToken);
    // pulse + data_deletion are always private
    const canBePublic = data.category === "question" || data.category === "bug";
    const is_public = canBePublic && !!data.isPublic;
    const { data: row, error } = await context.supabase
      .from("support_tickets")
      .insert({
        author_id: context.userId,
        category: data.category,
        title: data.title,
        body: data.body,
        is_public,
      })
      .select("id")
      .single();
    if (error) throw error;
    return row;
  });

export const replyToTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        ticketId: z.string().uuid(),
        body: z.string().trim().min(1).max(5000),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("support_ticket_replies").insert({
      ticket_id: data.ticketId,
      author_id: context.userId,
      body: data.body,
      is_admin: false,
    });
    if (error) throw error;
    // bump updated_at
    await context.supabase
      .from("support_tickets")
      .update({ status: "awaiting_user" })
      .eq("id", data.ticketId)
      .eq("author_id", context.userId);
    return { ok: true };
  });

export const setTicketPublic = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        ticketId: z.string().uuid(),
        isPublic: z.boolean(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("support_tickets")
      .update({ is_public: data.isPublic })
      .eq("id", data.ticketId)
      .eq("author_id", context.userId);
    if (error) throw error;
    return { ok: true };
  });
