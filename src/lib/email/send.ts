import { supabase } from "@/integrations/supabase/client";

interface SendArgs {
  templateName: string;
  recipientEmail: string;
  idempotencyKey?: string;
  templateData?: Record<string, unknown>;
}

export async function sendTransactionalEmail(args: SendArgs): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Not signed in");
  const res = await fetch("/lovable/email/transactional/send", {
    method: "POST",
    headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(args),
  });
  if (!res.ok) {
    let msg = `Email send failed (${res.status})`;
    try {
      msg = (await res.json()).error ?? msg;
    } catch {
      /* noop */
    }
    throw new Error(msg);
  }
}
