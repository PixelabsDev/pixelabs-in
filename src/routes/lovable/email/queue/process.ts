import { sendLovableEmail } from "@lovable.dev/email-js";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { createFileRoute } from "@tanstack/react-router";

const MAX_RETRIES = 5;
const DEFAULT_BATCH_SIZE = 10;
const DEFAULT_SEND_DELAY_MS = 200;
const DEFAULT_AUTH_TTL_MINUTES = 15;
const DEFAULT_TRANSACTIONAL_TTL_MINUTES = 60;

// Check if an error is a rate-limit (429) response.
// Uses EmailAPIError.status when available (email-js >=0.x with structured errors),
// falls back to parsing the error message for older versions.
function isRateLimited(error: unknown): boolean {
  if (error && typeof error === "object" && "status" in error) {
    return (error as { status: number }).status === 429;
  }
  return error instanceof Error && error.message.includes("429");
}

// Check if an error is a forbidden (403) response. Retrying won't help.
// Move straight to DLQ.
function isForbidden(error: unknown): boolean {
  if (error && typeof error === "object" && "status" in error) {
    return (error as { status: number }).status === 403;
  }
  return error instanceof Error && error.message.includes("403");
}

// Extract Retry-After seconds from a structured EmailAPIError, or default to 60s.
function getRetryAfterSeconds(error: unknown): number {
  if (error && typeof error === "object" && "retryAfterSeconds" in error) {
    return (error as { retryAfterSeconds: number | null }).retryAfterSeconds ?? 60;
  }
  return 60;
}

async function moveToDlq(
  supabase: SupabaseClient<Database>,
  queue: string,
  msg: { msg_id: number; message: Json },
  reason: string,
  pendingEmailLogs?: {
    message_id: string | null | undefined;
    template_name: string;
    recipient_email: string;
    status: string;
    error_message?: string;
  }[],
): Promise<void> {
  const payload = parseQueuedEmail(msg.message);
  const logEntry = {
    message_id: payload?.message_id ?? null,
    template_name: payload?.label ?? queue,
    recipient_email: payload?.to ?? "unknown",
    status: "dlq",
    error_message: reason,
  };

  if (pendingEmailLogs) {
    pendingEmailLogs.push(logEntry);
  } else {
    await supabase.from("email_send_log").insert(logEntry);
  }

  const { error } = await supabase.rpc("move_to_dlq", {
    source_queue: queue,
    dlq_name: `${queue}_dlq`,
    message_id: msg.msg_id,
    payload: msg.message,
  });
  if (error) {
    console.error("Failed to move message to DLQ", { queue, msg_id: msg.msg_id, reason, error });
  }
}

type QueuedEmail = {
  message_id?: string;
  run_id?: string;
  to: string;
  from: string;
  sender_domain?: string;
  subject: string;
  html: string;
  text: string;
  purpose?: string;
  label?: string;
  idempotency_key?: string;
  unsubscribe_token?: string;
  queued_at?: string;
};

function parseQueuedEmail(value: Json): QueuedEmail | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, Json>;
  const required = ["to", "from", "subject", "html", "text"] as const;
  if (required.some((key) => typeof row[key] !== "string")) return null;
  const optionalString = (key: string) =>
    typeof row[key] === "string" ? (row[key] as string) : undefined;
  return {
    to: row.to as string,
    from: row.from as string,
    subject: row.subject as string,
    html: row.html as string,
    text: row.text as string,
    message_id: optionalString("message_id"),
    run_id: optionalString("run_id"),
    sender_domain: optionalString("sender_domain"),
    purpose: optionalString("purpose"),
    label: optionalString("label"),
    idempotency_key: optionalString("idempotency_key"),
    unsubscribe_token: optionalString("unsubscribe_token"),
    queued_at: optionalString("queued_at"),
  };
}

export const Route = createFileRoute("/lovable/email/queue/process")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const apiKey = process.env.LOVABLE_API_KEY;
        const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
        const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

        if (!apiKey || !supabaseUrl || !supabaseServiceKey) {
          console.error("Missing required environment variables");
          return Response.json({ error: "Server configuration error" }, { status: 500 });
        }

        // Verify the caller is authorized with the service role key.
        // In the TanStack stack, the pg_cron job sends the service role key as a Bearer token.
        const authHeader = request.headers.get("Authorization");
        if (!authHeader?.startsWith("Bearer ")) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }

        const token = authHeader.slice("Bearer ".length).trim();
        if (token !== supabaseServiceKey) {
          return Response.json({ error: "Forbidden" }, { status: 403 });
        }

        const supabase = createClient<Database>(supabaseUrl, supabaseServiceKey);

        // 1. Check rate-limit cooldown and read queue config
        const { data: state } = await supabase
          .from("email_send_state")
          .select(
            "retry_after_until, batch_size, send_delay_ms, auth_email_ttl_minutes, transactional_email_ttl_minutes",
          )
          .single();

        if (state?.retry_after_until && new Date(state.retry_after_until) > new Date()) {
          return Response.json({ skipped: true, reason: "rate_limited" });
        }

        const batchSize = state?.batch_size ?? DEFAULT_BATCH_SIZE;
        const sendDelayMs = state?.send_delay_ms ?? DEFAULT_SEND_DELAY_MS;
        const ttlMinutes: Record<string, number> = {
          auth_emails: state?.auth_email_ttl_minutes ?? DEFAULT_AUTH_TTL_MINUTES,
          transactional_emails:
            state?.transactional_email_ttl_minutes ?? DEFAULT_TRANSACTIONAL_TTL_MINUTES,
        };

        let totalProcessed = 0;

        // 2. Process auth_emails first (priority), then transactional_emails
        for (const queue of ["auth_emails", "transactional_emails"]) {
          const { data: messages, error: readError } = await supabase.rpc("read_email_batch", {
            queue_name: queue,
            batch_size: batchSize,
            vt: 30,
          });

          if (readError) {
            console.error("Failed to read email batch", { queue, error: readError });
            continue;
          }

          if (!messages?.length) continue;

          // Retry budget is based on real send failures, not pgmq read_ct.
          const messageIds = Array.from(
            new Set(
              messages
                .map((msg) => parseQueuedEmail(msg.message)?.message_id ?? null)
                .filter((id: string | null): id is string => Boolean(id)),
            ),
          );
          const failedAttemptsByMessageId = new Map<string, number>();
          if (messageIds.length > 0) {
            const { data: failedRows, error: failedRowsError } = await supabase
              .from("email_send_log")
              .select("message_id")
              .in("message_id", messageIds)
              .eq("status", "failed");

            if (failedRowsError) {
              console.error("Failed to load failed-attempt counters", {
                queue,
                error: failedRowsError,
              });
            } else {
              for (const row of failedRows ?? []) {
                const messageId = row?.message_id;
                if (typeof messageId !== "string" || !messageId) continue;
                failedAttemptsByMessageId.set(
                  messageId,
                  (failedAttemptsByMessageId.get(messageId) ?? 0) + 1,
                );
              }
            }
          }

          const pendingEmailLogs: {
            message_id: string | null | undefined;
            template_name: string;
            // Present in the email_send_log table; missing from the generated types.
            error_message?: string;
            recipient_email: string;
            status: string;
          }[] = [];
          const successfulMessageIds: number[] = [];

          const flushDeletes = async () => {
            if (successfulMessageIds.length > 0) {
              const {
                error: delError,
              } = // `delete_email_batch` exists in the database but not in the generated types.
                await supabase.rpc(
                  "delete_email_batch" as never,
                  {
                    queue_name: queue,
                    message_ids: successfulMessageIds,
                  } as never,
                );
              if (delError) {
                console.error("Failed to delete batch of sent messages from queue", {
                  queue,
                  error: delError,
                });
              }
              successfulMessageIds.length = 0; // Clear the array
            }
          };

          for (let i = 0; i < messages.length; i++) {
            const msg = messages[i];
            const payload = parseQueuedEmail(msg.message);
            if (!payload) {
              await moveToDlq(
                supabase,
                queue,
                msg,
                "Invalid queued email payload",
                pendingEmailLogs,
              );
              continue;
            }
            const failedAttempts =
              payload?.message_id && typeof payload.message_id === "string"
                ? (failedAttemptsByMessageId.get(payload.message_id) ?? 0)
                : (msg.read_ct ?? 0);

            // Drop expired messages (TTL exceeded).
            // Prefer payload.queued_at when present; fall back to PGMQ's enqueued_at
            // which is always set by the queue.
            const queuedAt = payload.queued_at;
            if (queuedAt) {
              const ageMs = Date.now() - new Date(queuedAt).getTime();
              const maxAgeMs = ttlMinutes[queue] * 60 * 1000;
              if (ageMs > maxAgeMs) {
                console.warn("Email expired (TTL exceeded)", {
                  queue,
                  msg_id: msg.msg_id,
                  queued_at: queuedAt,
                  ttl_minutes: ttlMinutes[queue],
                });
                await moveToDlq(
                  supabase,
                  queue,
                  msg,
                  `TTL exceeded (${ttlMinutes[queue]} minutes)`,
                  pendingEmailLogs,
                );
                continue;
              }
            }

            // Move to DLQ if max failed send attempts reached.
            if (failedAttempts >= MAX_RETRIES) {
              await moveToDlq(
                supabase,
                queue,
                msg,
                `Max retries (${MAX_RETRIES}) exceeded (attempted ${failedAttempts} times)`,
                pendingEmailLogs,
              );
              continue;
            }

            // Guard: skip if another worker already sent this message (VT expired race)
            if (payload.message_id) {
              const { data: alreadySent } = await supabase
                .from("email_send_log")
                .select("id")
                .eq("message_id", payload.message_id)
                .eq("status", "sent")
                .maybeSingle();

              if (alreadySent) {
                console.warn("Skipping duplicate send (already sent)", {
                  queue,
                  msg_id: msg.msg_id,
                  message_id: payload.message_id,
                });
                successfulMessageIds.push(msg.msg_id);
                continue;
              }
            }

            try {
              await sendLovableEmail(
                {
                  run_id: payload.run_id,
                  to: payload.to,
                  from: payload.from,
                  sender_domain: payload.sender_domain,
                  subject: payload.subject,
                  html: payload.html,
                  text: payload.text,
                  purpose: payload.purpose,
                  label: payload.label,
                  idempotency_key: payload.idempotency_key,
                  unsubscribe_token: payload.unsubscribe_token,
                  message_id: payload.message_id,
                },
                { apiKey, sendUrl: process.env.LOVABLE_SEND_URL },
              );

              // Log success (deferred for bulk insert)
              pendingEmailLogs.push({
                message_id: payload.message_id,
                template_name: payload.label || queue,
                recipient_email: payload.to,
                status: "sent",
              });

              successfulMessageIds.push(msg.msg_id);
              totalProcessed++;
            } catch (error) {
              const errorMsg = error instanceof Error ? error.message : String(error);
              console.error("Email send failed", {
                queue,
                msg_id: msg.msg_id,
                read_ct: msg.read_ct,
                failed_attempts: failedAttempts,
                error: errorMsg,
              });

              if (isRateLimited(error)) {
                pendingEmailLogs.push({
                  message_id: payload.message_id,
                  template_name: payload.label || queue,
                  recipient_email: payload.to,
                  status: "failed",
                  error_message: errorMsg.slice(0, 1000),
                });

                const retryAfterSecs = getRetryAfterSeconds(error);
                await supabase
                  .from("email_send_state")
                  .update({
                    retry_after_until: new Date(Date.now() + retryAfterSecs * 1000).toISOString(),
                    updated_at: new Date().toISOString(),
                  })
                  .eq("id", 1);

                // Stop processing — remaining messages stay in queue (VT expires, retried next cycle)
                if (pendingEmailLogs.length > 0) {
                  const { error: insertError } = await supabase
                    .from("email_send_log")
                    .insert(pendingEmailLogs);
                  if (insertError) {
                    console.error("Failed to bulk insert successful email logs before stopping", {
                      queue,
                      error: insertError,
                    });
                  }
                }
                await flushDeletes();
                return Response.json({ processed: totalProcessed, stopped: "rate_limited" });
              }

              // 403s are permanent configuration or authorization failures for this
              // message, so move straight to DLQ and stop processing the rest of the batch.
              if (isForbidden(error)) {
                await moveToDlq(supabase, queue, msg, errorMsg.slice(0, 1000), pendingEmailLogs);
                if (pendingEmailLogs.length > 0) {
                  const { error: insertError } = await supabase
                    .from("email_send_log")
                    .insert(pendingEmailLogs);
                  if (insertError) {
                    console.error("Failed to bulk insert successful email logs before stopping", {
                      queue,
                      error: insertError,
                    });
                  }
                }
                await flushDeletes();
                return Response.json({ processed: totalProcessed, stopped: "forbidden" });
              }

              // Log non-429 failures to track real retry attempts.
              pendingEmailLogs.push({
                message_id: payload.message_id,
                template_name: payload.label || queue,
                recipient_email: payload.to,
                status: "failed",
                error_message: errorMsg.slice(0, 1000),
              });
              if (payload?.message_id && typeof payload.message_id === "string") {
                failedAttemptsByMessageId.set(payload.message_id, failedAttempts + 1);
              }

              // Non-429 errors: message stays invisible until VT expires, then retried
            }

            // Small delay between sends to smooth bursts
            if (i < messages.length - 1) {
              await new Promise((r) => setTimeout(r, sendDelayMs));
            }
          }

          if (pendingEmailLogs.length > 0) {
            const { error: insertError } = await supabase
              .from("email_send_log")
              .insert(pendingEmailLogs);
            if (insertError) {
              console.error("Failed to bulk insert successful email logs", {
                queue,
                error: insertError,
              });
            }
          }
          // Delete all successfully processed messages in one batch at the end of the queue
          await flushDeletes();
        }

        return Response.json({ processed: totalProcessed });
      },
    },
  },
});
