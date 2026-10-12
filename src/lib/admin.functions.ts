import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function sendEmailViaInternalRoute(args: {
  templateName: string;
  recipientEmail: string;
  idempotencyKey?: string;
  templateData?: Record<string, unknown>;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const req = getRequest();
    const reqUrl = new URL(req.url);
    const base = `${reqUrl.protocol}//${reqUrl.host}`;
    const auth = req.headers.get("authorization") ?? "";
    const res = await fetch(`${base}/lovable/email/transactional/send`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: auth },
      body: JSON.stringify(args),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return { ok: false, error: `email_send_failed_${res.status}:${text.slice(0, 200)}` };
    }
    return { ok: true };
  } catch (e: unknown) {
    return { ok: false, error: e instanceof Error ? e.message : "email_send_threw" };
  }
}

const SANCTION_LABELS: Record<string, string> = {
  temp_ban: "Temporary ban",
  perm_ban: "Permanent ban",
  age_restrict: "Age restriction (18+)",
  warning: "Warning",
};

async function notifySanction(
  userId: string,
  kind: "applied" | "lifted",
  opts: { type: string; reason?: string | null; expiresAt?: string | null },
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: userResp } = await supabaseAdmin.auth.admin.getUserById(userId);
    const email = userResp?.user?.email;
    if (!email) return { ok: false, error: "no_email" };
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("display_name, username")
      .eq("id", userId)
      .maybeSingle();
    const label = SANCTION_LABELS[opts.type] ?? "Account restriction";
    return await sendEmailViaInternalRoute({
      templateName: kind === "applied" ? "sanction-applied" : "sanction-lifted",
      recipientEmail: email,
      idempotencyKey: `sanction-${kind}-${userId}-${Date.now()}`,
      templateData: {
        siteName: "Pixelabs.in",
        displayName: profile?.display_name ?? profile?.username ?? "there",
        sanctionLabel: label,
        reason: opts.reason ?? "",
        expiresAt: opts.expiresAt
          ? new Date(opts.expiresAt).toLocaleDateString("en-GB", {
              day: "numeric",
              month: "long",
              year: "numeric",
            })
          : "",
      },
    });
  } catch (e: unknown) {
    return { ok: false, error: e instanceof Error ? e.message : "notify_failed" };
  }
}

async function assertAdmin(ctx: { supabase: SupabaseClient<Database>; userId: string }) {
  const { data, error } = await ctx.supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", ctx.userId)
    .eq("role", "admin")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Forbidden");
}

async function logAction(
  adminId: string,
  action: string,
  target_type: string,
  target_id: string | null,
  reason: string | null,
) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await supabaseAdmin.from("moderation_log").insert({
    admin_id: adminId,
    action,
    target_type,
    target_id,
    reason,
  });
}

export const adminOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [tickets, reports, sanctions, posts] = await Promise.all([
      supabaseAdmin
        .from("support_tickets")
        .select("status", { count: "exact", head: true })
        .neq("status", "resolved"),
      supabaseAdmin.from("reports").select("id", { count: "exact", head: true }),
      supabaseAdmin
        .from("user_sanctions")
        .select("id", { count: "exact", head: true })
        .is("lifted_at", null),
      supabaseAdmin.from("posts").select("id", { count: "exact", head: true }),
    ]);
    return {
      openTickets: tickets.count ?? 0,
      totalReports: reports.count ?? 0,
      activeSanctions: sanctions.count ?? 0,
      totalPosts: posts.count ?? 0,
    };
  });

export const listAllTickets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { data, error } = await context.supabase
      .from("support_tickets")
      .select("id, title, category, status, is_public, author_id, created_at, updated_at")
      .order("updated_at", { ascending: false })
      .limit(200);
    if (error) throw error;
    return data ?? [];
  });

export const adminGetTicket = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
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

export const adminReplyToTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        ticketId: z.string().uuid(),
        body: z.string().trim().min(1).max(5000),
        sendEmail: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { error } = await context.supabase.from("support_ticket_replies").insert({
      ticket_id: data.ticketId,
      author_id: context.userId,
      body: data.body,
      is_admin: true,
    });
    if (error) throw error;
    await context.supabase
      .from("support_tickets")
      .update({ status: "awaiting_user" })
      .eq("id", data.ticketId);
    await logAction(context.userId, "ticket_reply", "support_ticket", data.ticketId, null);

    let emailed = false;
    let emailError: string | undefined;
    if (data.sendEmail !== false) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: ticket } = await supabaseAdmin
        .from("support_tickets")
        .select("author_id, title")
        .eq("id", data.ticketId)
        .maybeSingle();
      if (ticket?.author_id) {
        const { data: userResp } = await supabaseAdmin.auth.admin.getUserById(ticket.author_id);
        const email = userResp?.user?.email;
        if (email) {
          const reqUrl = new URL(getRequest().url);
          const ticketUrl = `${reqUrl.protocol}//${reqUrl.host}/support/${data.ticketId}`;
          const preview = data.body.length > 280 ? `${data.body.slice(0, 280)}…` : data.body;
          const result = await sendEmailViaInternalRoute({
            templateName: "support-reply",
            recipientEmail: email,
            idempotencyKey: `ticket-reply-${data.ticketId}-${Date.now()}`,
            templateData: {
              siteName: "Pixelabs.in",
              ticketTitle: ticket.title ?? "your support ticket",
              ticketUrl,
              replyPreview: preview,
              adminName: "Pixelabs support",
            },
          });
          emailed = result.ok;
          emailError = result.error;
        }
      }
    }
    return { ok: true, emailed, emailError };
  });

const adminEmailSchema = z.object({
  recipientEmail: z.string().email().max(320),
  subject: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(10000),
});

export const adminSendCustomEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => adminEmailSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const result = await sendEmailViaInternalRoute({
      templateName: "admin-message",
      recipientEmail: data.recipientEmail,
      idempotencyKey: `admin-msg-${context.userId}-${Date.now()}`,
      templateData: {
        siteName: "Pixelabs.in",
        subject: data.subject,
        messageBody: data.body,
        senderName: "Pixelabs team",
      },
    });
    await logAction(
      context.userId,
      "admin_email_sent",
      "email",
      null,
      `to:${data.recipientEmail}|subject:${data.subject}`,
    );
    if (!result.ok) {
      throw new Error(result.error ?? "Failed to send email");
    }
    return { ok: true };
  });

export const adminSetTicketStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        ticketId: z.string().uuid(),
        status: z.enum(["open", "awaiting_user", "resolved"]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { error } = await context.supabase
      .from("support_tickets")
      .update({ status: data.status })
      .eq("id", data.ticketId);
    if (error) throw error;
    await logAction(context.userId, `ticket_${data.status}`, "support_ticket", data.ticketId, null);
    return { ok: true };
  });

export const listAllReports = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { data, error } = await context.supabase
      .from("reports")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw error;
    return data ?? [];
  });

export const adminResolveReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        reportId: z.string().uuid(),
        status: z.string().min(1).max(50),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { error } = await context.supabase
      .from("reports")
      .update({ status: data.status })
      .eq("id", data.reportId);
    if (error) throw error;
    await logAction(context.userId, `report_${data.status}`, "report", data.reportId, null);
    return { ok: true };
  });

export const listAllUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ search: z.string().max(100).optional() }).parse(d ?? {}))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    let q = context.supabase
      .from("profiles")
      .select("id, username, display_name, avatar_url, age_restricted, verified, created_at")
      .order("created_at", { ascending: false })
      .limit(200);
    if (data.search && data.search.trim()) {
      // L2: strip characters that alter PostgREST .or() filter structure
      // (commas split conditions, parens group them, quotes toggle
      // quoting) so user input can never reshape the query.
      const term = data.search.trim().replace(/[,()"\\]/g, " ");
      if (term) {
        const s = `%${term}%`;
        q = q.or(`username.ilike.${s},display_name.ilike.${s}`);
      }
    }
    const { data: users, error } = await q;
    if (error) throw error;

    const ids = (users ?? []).map((u) => u.id);
    const { data: sanctions } = await context.supabase
      .from("user_sanctions")
      .select("id, user_id, type, expires_at, lifted_at")
      .in("user_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
    return { users: users ?? [], sanctions: sanctions ?? [] };
  });

export const adminSanctionUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        userId: z.string().uuid(),
        type: z.enum(["temp_ban", "perm_ban", "age_restrict", "warning"]),
        reason: z.string().max(2000).optional(),
        expiresInDays: z.number().int().positive().max(3650).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const expires_at =
      data.type === "temp_ban" && data.expiresInDays
        ? new Date(Date.now() + data.expiresInDays * 86400000).toISOString()
        : null;
    const { error } = await context.supabase.from("user_sanctions").insert({
      user_id: data.userId,
      type: data.type,
      reason: data.reason ?? null,
      expires_at,
      created_by: context.userId,
    });
    if (error) throw error;

    if (data.type === "age_restrict") {
      await context.supabase
        .from("profiles")
        .update({ age_restricted: true })
        .eq("id", data.userId);
    }
    await logAction(
      context.userId,
      `sanction_${data.type}`,
      "user",
      data.userId,
      data.reason ?? null,
    );

    const mail = await notifySanction(data.userId, "applied", {
      type: data.type,
      reason: data.reason ?? null,
      expiresAt: expires_at,
    });
    return { ok: true, emailed: mail.ok, emailError: mail.error };
  });

export const adminLiftSanction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ sanctionId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { data: sanction } = await context.supabase
      .from("user_sanctions")
      .select("user_id, type")
      .eq("id", data.sanctionId)
      .maybeSingle();
    const { error } = await context.supabase
      .from("user_sanctions")
      .update({ lifted_at: new Date().toISOString() })
      .eq("id", data.sanctionId);
    if (error) throw error;
    if (sanction?.type === "age_restrict") {
      await context.supabase
        .from("profiles")
        .update({ age_restricted: false })
        .eq("id", sanction.user_id);
    }
    await logAction(context.userId, "sanction_lifted", "sanction", data.sanctionId, null);

    let mail: { ok: boolean; error?: string } = { ok: false, error: "no_user" };
    if (sanction?.user_id) {
      mail = await notifySanction(sanction.user_id, "lifted", { type: sanction.type });
    }
    return { ok: true, emailed: mail.ok, emailError: mail.error };
  });

export const listAllPostsForMod = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { data, error } = await context.supabase
      .from("posts")
      .select("id, title, slug, author_id, published, is_private, created_at")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw error;
    return data ?? [];
  });

export const adminDeletePost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        postId: z.string().uuid(),
        reason: z.string().max(2000).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { error } = await context.supabase.from("posts").delete().eq("id", data.postId);
    if (error) throw error;
    await logAction(context.userId, "post_deleted", "post", data.postId, data.reason ?? null);
    return { ok: true };
  });

/**
 * Take a post out of public view without destroying the author's work.
 *
 * is_private hides it from the feed, search, the sitemap and every other
 * public surface, and the public article page stops rendering it for anyone
 * but its author — so search engines can no longer read or index it. The
 * content stays in the database, so the author keeps their work and an admin
 * can restore it with one click.
 */
export const adminSetPostVisibility = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        postId: z.string().uuid(),
        isPrivate: z.boolean(),
        reason: z.string().max(2000).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("posts")
      .update({ is_private: data.isPrivate })
      .eq("id", data.postId);
    if (error) throw error;
    await logAction(
      context.userId,
      data.isPrivate ? "post_made_private" : "post_made_public",
      "post",
      data.postId,
      data.reason ?? null,
    );
    return { ok: true };
  });

export const listAllNotesForMod = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { data, error } = await context.supabase
      .from("notes")
      .select("id, body, author_id, is_private, created_at")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw error;
    return data ?? [];
  });

export const adminDeleteNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        noteId: z.string().uuid(),
        reason: z.string().max(2000).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { error } = await context.supabase.from("notes").delete().eq("id", data.noteId);
    if (error) throw error;
    await logAction(context.userId, "note_deleted", "note", data.noteId, data.reason ?? null);
    return { ok: true };
  });
