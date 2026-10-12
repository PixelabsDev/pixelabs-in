import * as React from "react";
import { render } from "react-email";
import { createClient } from "@supabase/supabase-js";
import { createFileRoute } from "@tanstack/react-router";
import { TEMPLATES } from "@/lib/email-templates/registry";

// Configuration baked in at scaffold time
const SITE_NAME = "pixelabs-in";
// SENDER_DOMAIN is the verified sender subdomain FQDN (e.g., "notify.example.com").
// It MUST match the subdomain delegated to Lovable's nameservers. NEVER use the root domain.
const SENDER_DOMAIN = "notify.pixelabs.in";
// FROM_DOMAIN is the domain shown in the From: header (e.g., "example.com").
// Can be the root domain when display_from_root is enabled — this is cosmetic only.
const FROM_DOMAIN = SENDER_DOMAIN;

function redactEmail(email: string | null | undefined): string {
  if (!email) return "***";
  const [localPart, domain] = email.split("@");
  if (!localPart || !domain) return "***";
  return `${localPart[0]}***@${domain}`;
}

// Generate a cryptographically random 32-byte hex token
function generateToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export const Route = createFileRoute("/lovable/email/transactional/send")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
        const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

        if (!supabaseUrl || !supabaseServiceKey) {
          console.error("Missing required environment variables");
          return Response.json({ error: "Server configuration error" }, { status: 500 });
        }

        // Verify the caller has a valid Supabase auth token.
        // In TanStack, there is no Supabase gateway — we validate the JWT ourselves.
        const authHeader = request.headers.get("Authorization");
        if (!authHeader?.startsWith("Bearer ")) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }

        const token = authHeader.slice("Bearer ".length).trim();
        const supabase = createClient(supabaseUrl, supabaseServiceKey);
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser(token);

        if (authError || !user) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }

        // Admin-only gate (code review H4 / credential finding 4): every
        // template in the registry (support replies, admin messages,
        // sanction notices) is a site-team operation. Previously ANY
        // signed-in user could send ANY template to ANY recipient with
        // caller-controlled data from the verified noreply@ sender domain.
        const { data: roleRows } = await supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", user.id)
          .eq("role", "admin")
          .limit(1);

        if (!roleRows || roleRows.length === 0) {
          console.warn("Non-admin transactional send blocked", {
            user_id: user.id,
          });
          return Response.json(
            { error: "Only the site team can send this email" },
            { status: 403 },
          );
        }

        // Parse request body
        let templateName: string;
        let recipientEmail: string;
        let idempotencyKey: string;
        let messageId: string;
        let templateData: Record<string, unknown> = {};
        try {
          const body = (await request.json()) as Record<string, unknown>;
          templateName =
            (typeof body.templateName === "string" && body.templateName) ||
            (typeof body.template_name === "string" && body.template_name) ||
            "";
          recipientEmail =
            (typeof body.recipientEmail === "string" && body.recipientEmail) ||
            (typeof body.recipient_email === "string" && body.recipient_email) ||
            "";
          messageId = crypto.randomUUID();
          idempotencyKey =
            (typeof body.idempotencyKey === "string" && body.idempotencyKey) ||
            (typeof body.idempotency_key === "string" && body.idempotency_key) ||
            messageId;
          if (
            body.templateData &&
            typeof body.templateData === "object" &&
            !Array.isArray(body.templateData)
          ) {
            templateData = Object.fromEntries(
              Object.entries(body.templateData).filter(
                (entry): entry is [string, string] => typeof entry[1] === "string",
              ),
            );
          }
        } catch {
          return Response.json({ error: "Invalid JSON in request body" }, { status: 400 });
        }

        if (!templateName) {
          return Response.json({ error: "templateName is required" }, { status: 400 });
        }

        // 1. Look up template from registry (early — needed to resolve recipient)
        const template = TEMPLATES[templateName];

        if (!template) {
          console.error("Template not found in registry", { templateName });
          return Response.json(
            {
              error: `Template '${templateName}' not found. Available: ${Object.keys(TEMPLATES).join(", ")}`,
            },
            { status: 404 },
          );
        }

        // Resolve effective recipient: template-level `to` takes precedence over
        // the caller-provided recipientEmail. This allows notification templates
        // to always send to a fixed address (e.g., site owner from env var).
        const effectiveRecipient = template.to || recipientEmail;

        if (!effectiveRecipient) {
          return Response.json(
            {
              error: "recipientEmail is required (unless the template defines a fixed recipient)",
            },
            { status: 400 },
          );
        }

        // Per-user hourly send budget (admins included) so a compromised
        // admin session cannot use the verified sender as a bulk relay.
        const budgetSince = new Date(Date.now() - 60 * 60 * 1000).toISOString();
        const { count: recentSends } = await supabase
          .from("transactional_send_log")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id)
          .gte("created_at", budgetSince);

        if ((recentSends ?? 0) >= 60) {
          return Response.json(
            { error: "Too many emails sent this hour. Please try again later." },
            { status: 429 },
          );
        }

        await supabase.from("transactional_send_log").insert({
          user_id: user.id,
          template: templateName,
          recipient: effectiveRecipient,
        });

        // 2. Check suppression list (fail-closed: if we can't verify, don't send)
        const { data: suppressed, error: suppressionError } = await supabase
          .from("suppressed_emails")
          .select("id")
          .eq("email", effectiveRecipient.toLowerCase())
          .maybeSingle();

        if (suppressionError) {
          console.error("Suppression check failed — refusing to send", {
            error: suppressionError,
            recipient_redacted: redactEmail(effectiveRecipient),
          });
          return Response.json({ error: "Failed to verify suppression status" }, { status: 500 });
        }

        if (suppressed) {
          // Log the suppressed attempt
          await supabase.from("email_send_log").insert({
            message_id: messageId,
            template_name: templateName,
            recipient_email: effectiveRecipient,
            status: "suppressed",
          });

          console.log("Email suppressed", {
            templateName,
            recipient_redacted: redactEmail(effectiveRecipient),
          });
          return Response.json({ success: false, reason: "email_suppressed" });
        }

        // 3. Get or create unsubscribe token (one token per email address)
        const normalizedEmail = effectiveRecipient.toLowerCase();
        let unsubscribeToken: string;

        // Check for existing token for this email
        const { data: existingToken, error: tokenLookupError } = await supabase
          .from("email_unsubscribe_tokens")
          .select("token, used_at")
          .eq("email", normalizedEmail)
          .maybeSingle();

        if (tokenLookupError) {
          console.error("Token lookup failed", {
            error: tokenLookupError,
            email_redacted: redactEmail(normalizedEmail),
          });
          await supabase.from("email_send_log").insert({
            message_id: messageId,
            template_name: templateName,
            recipient_email: effectiveRecipient,
            status: "failed",
            error_message: "Failed to look up unsubscribe token",
          });
          return Response.json({ error: "Failed to prepare email" }, { status: 500 });
        }

        if (existingToken && !existingToken.used_at) {
          // Reuse existing unused token
          unsubscribeToken = existingToken.token;
        } else if (!existingToken) {
          // Create new token — upsert handles concurrent inserts gracefully
          unsubscribeToken = generateToken();
          const { error: tokenError } = await supabase
            .from("email_unsubscribe_tokens")
            .upsert(
              { token: unsubscribeToken, email: normalizedEmail },
              { onConflict: "email", ignoreDuplicates: true },
            );

          if (tokenError) {
            console.error("Failed to create unsubscribe token", {
              error: tokenError,
            });
            await supabase.from("email_send_log").insert({
              message_id: messageId,
              template_name: templateName,
              recipient_email: effectiveRecipient,
              status: "failed",
              error_message: "Failed to create unsubscribe token",
            });
            return Response.json({ error: "Failed to prepare email" }, { status: 500 });
          }

          // If another request raced us, our upsert was silently ignored.
          // Re-read to get the actual stored token.
          const { data: storedToken, error: reReadError } = await supabase
            .from("email_unsubscribe_tokens")
            .select("token")
            .eq("email", normalizedEmail)
            .maybeSingle();

          if (reReadError || !storedToken) {
            console.error("Failed to read back unsubscribe token after upsert", {
              error: reReadError,
              email_redacted: redactEmail(normalizedEmail),
            });
            await supabase.from("email_send_log").insert({
              message_id: messageId,
              template_name: templateName,
              recipient_email: effectiveRecipient,
              status: "failed",
              error_message: "Failed to confirm unsubscribe token storage",
            });
            return Response.json({ error: "Failed to prepare email" }, { status: 500 });
          }
          unsubscribeToken = storedToken.token;
        } else {
          // The address was deliberately removed from the suppression list, so rotate
          // its previously-used token instead of treating stale token state as a new
          // unsubscribe. A future unsubscribe will still add the address back to the
          // suppression list through the normal flow.
          unsubscribeToken = generateToken();
          const expiresAt = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString();
          const { error: tokenResetError } = await supabase
            .from("email_unsubscribe_tokens")
            .update({
              token: unsubscribeToken,
              used_at: null,
              expires_at: expiresAt,
            })
            .eq("email", normalizedEmail);

          if (tokenResetError) {
            console.error("Failed to rotate unsubscribe token", {
              error: tokenResetError,
              email_redacted: redactEmail(normalizedEmail),
            });
            await supabase.from("email_send_log").insert({
              message_id: messageId,
              template_name: templateName,
              recipient_email: effectiveRecipient,
              status: "failed",
              error_message: "Failed to rotate unsubscribe token",
            });
            return Response.json({ error: "Failed to prepare email" }, { status: 500 });
          }
        }

        // 4. Render React Email template to HTML and plain text
        const element = React.createElement(
          template.component as React.ComponentType<Record<string, unknown>>,
          templateData,
        );
        const html = await render(element);
        const plainText = await render(element, { plainText: true });

        // Resolve subject — supports static string or dynamic function
        const resolvedSubject =
          typeof template.subject === "function"
            ? template.subject(templateData)
            : template.subject;

        // 5. Enqueue the pre-rendered email for async processing by the dispatcher.
        // The dispatcher (process-email-queue) handles sending, retries, and rate-limit backoff.

        // Log pending BEFORE enqueue so we have a record even if enqueue crashes
        await supabase.from("email_send_log").insert({
          message_id: messageId,
          template_name: templateName,
          recipient_email: effectiveRecipient,
          status: "pending",
        });

        const { error: enqueueError } = await supabase.rpc("enqueue_email", {
          queue_name: "transactional_emails",
          payload: {
            message_id: messageId,
            to: effectiveRecipient,
            from: `Pixelabs.in <noreply@${FROM_DOMAIN}>`,
            sender_domain: SENDER_DOMAIN,
            subject: resolvedSubject,
            html,
            text: plainText,
            purpose: "transactional",
            label: templateName,
            idempotency_key: idempotencyKey,
            unsubscribe_token: unsubscribeToken,
            queued_at: new Date().toISOString(),
          },
        });

        if (enqueueError) {
          console.error("Failed to enqueue email", {
            error: enqueueError,
            templateName,
            recipient_redacted: redactEmail(effectiveRecipient),
          });

          await supabase.from("email_send_log").insert({
            message_id: messageId,
            template_name: templateName,
            recipient_email: effectiveRecipient,
            status: "failed",
            error_message: "Failed to enqueue email",
          });

          return Response.json({ error: "Failed to enqueue email" }, { status: 500 });
        }

        console.log("Transactional email enqueued", {
          templateName,
          recipient_redacted: redactEmail(effectiveRecipient),
        });

        return Response.json({ success: true, queued: true });
      },
    },
  },
});
