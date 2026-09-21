import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const GATEWAY = "https://connector-gateway.lovable.dev/google_mail/gmail/v1";
const TARGET_INBOX = "hello@pixelabs.in";

async function assertAdmin(ctx: { supabase: any; userId: string }) {
  const { data, error } = await ctx.supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", ctx.userId)
    .eq("role", "admin")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Forbidden");
}

function gwHeaders(): Record<string, string> {
  const lovable = process.env.LOVABLE_API_KEY;
  const key = process.env.GOOGLE_MAIL_API_KEY;
  if (!lovable || !key) throw new Error("Gmail connector not configured");
  return {
    Authorization: `Bearer ${lovable}`,
    "X-Connection-Api-Key": key,
  };
}

function headerValue(headers: Array<{ name: string; value: string }> | undefined, name: string) {
  if (!headers) return "";
  const h = headers.find((x) => x.name?.toLowerCase() === name.toLowerCase());
  return h?.value ?? "";
}

function decodeBase64Url(input: string): string {
  try {
    const b64 = input.replace(/-/g, "+").replace(/_/g, "/");
    const pad = b64.length % 4 ? "=".repeat(4 - (b64.length % 4)) : "";
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const buf = (globalThis as any).Buffer
      ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (globalThis as any).Buffer.from(b64 + pad, "base64").toString("utf-8")
      : atob(b64 + pad);
    return buf;
  } catch {
    return "";
  }
}

interface GmailPart {
  mimeType?: string;
  body?: { data?: string; size?: number };
  parts?: GmailPart[];
}

function extractBody(payload: GmailPart | undefined): { text: string; html: string } {
  let text = "";
  let html = "";
  function walk(p?: GmailPart) {
    if (!p) return;
    if (p.body?.data) {
      const decoded = decodeBase64Url(p.body.data);
      if (p.mimeType === "text/plain" && !text) text = decoded;
      else if (p.mimeType === "text/html" && !html) html = decoded;
    }
    p.parts?.forEach(walk);
  }
  walk(payload);
  return { text, html };
}

export function stripQuotedText(text: string): string {
  if (!text) return "";
  const normalized = text.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  const cutPatterns: RegExp[] = [
    /^On .{1,200}wrote:\s*$/i,
    /^-{2,}\s*Original Message\s*-{2,}/i,
    /^_{5,}\s*$/,
    /^From: .+/i,
    /^Le .{1,200}a écrit ?:\s*$/i,
    /^El .{1,200}escribió:\s*$/i,
    /^Am .{1,200}schrieb .+:\s*$/i,
  ];
  let cutAt = -1;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim();
    if (cutPatterns.some((re) => re.test(l))) { cutAt = i; break; }
    if (l.startsWith(">")) { cutAt = i; break; }
  }
  let out = cutAt >= 0 ? lines.slice(0, cutAt).join("\n") : normalized;
  // Trim signature
  const sigIdx = out.indexOf("\n-- \n");
  if (sigIdx >= 0) out = out.slice(0, sigIdx);
  return out.replace(/\n{3,}/g, "\n\n").trim();
}

export function stripQuotedHtml(html: string): string {
  if (!html) return "";
  let out = html;
  // Remove Gmail quote blocks
  out = out.replace(/<blockquote[^>]*class="[^"]*gmail_quote[^"]*"[\s\S]*?<\/blockquote>/gi, "");
  out = out.replace(/<div[^>]*class="[^"]*gmail_quote[^"]*"[\s\S]*?<\/div>\s*(?=<\/body|$)/gi, "");
  // Remove "On ... wrote:" attribution div
  out = out.replace(/<div[^>]*class="[^"]*gmail_attr[^"]*"[\s\S]*?<\/div>/gi, "");
  // Outlook quoted block
  out = out.replace(/<div[^>]*id="appendonsend"[\s\S]*$/i, "");
  out = out.replace(/<div[^>]*id="divRplyFwdMsg"[\s\S]*$/i, "");
  // Generic blockquote (often used by mail clients)
  out = out.replace(/<blockquote[\s\S]*?<\/blockquote>/gi, "");
  return out;
}

export const listGmailInbox = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { pageToken?: string } | undefined) => d ?? {})
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const q = encodeURIComponent(`to:${TARGET_INBOX}`);
    const params = new URLSearchParams({ maxResults: "25", q: `to:${TARGET_INBOX}` });
    if (data.pageToken) params.set("pageToken", data.pageToken);
    const listRes = await fetch(`${GATEWAY}/users/me/messages?${params.toString()}`, {
      headers: gwHeaders(),
    });
    if (!listRes.ok) {
      const body = await listRes.text();
      throw new Error(`gmail_list_failed_${listRes.status}:${body.slice(0, 200)}`);
    }
    const list = (await listRes.json()) as {
      messages?: Array<{ id: string; threadId: string }>;
      nextPageToken?: string;
    };
    const ids = (list.messages ?? []).map((m) => m.id);
    const metas = await Promise.all(
      ids.map(async (id) => {
        const r = await fetch(
          `${GATEWAY}/users/me/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date&metadataHeaders=To`,
          { headers: gwHeaders() },
        );
        if (!r.ok) return null;
        const m = (await r.json()) as {
          id: string;
          threadId: string;
          snippet?: string;
          internalDate?: string;
          labelIds?: string[];
          payload?: { headers?: Array<{ name: string; value: string }> };
        };
        const hs = m.payload?.headers;
        return {
          id: m.id,
          threadId: m.threadId,
          snippet: m.snippet ?? "",
          internalDate: m.internalDate ?? "",
          isUnread: (m.labelIds ?? []).includes("UNREAD"),
          from: headerValue(hs, "From"),
          to: headerValue(hs, "To"),
          subject: headerValue(hs, "Subject"),
          date: headerValue(hs, "Date"),
        };
      }),
    );
    void q;
    return {
      messages: metas.filter((x): x is NonNullable<typeof x> => !!x),
      nextPageToken: list.nextPageToken ?? null,
    };
  });

export const getGmailMessage = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().min(1) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const r = await fetch(`${GATEWAY}/users/me/messages/${data.id}?format=full`, {
      headers: gwHeaders(),
    });
    if (!r.ok) {
      const body = await r.text();
      throw new Error(`gmail_get_failed_${r.status}:${body.slice(0, 200)}`);
    }
    const m = (await r.json()) as {
      id: string;
      threadId: string;
      snippet?: string;
      internalDate?: string;
      payload?: GmailPart & { headers?: Array<{ name: string; value: string }> };
    };
    const hs = m.payload?.headers;
    // Guardrail: only return if it was actually sent to our inbox
    const to = headerValue(hs, "To").toLowerCase();
    const cc = headerValue(hs, "Cc").toLowerCase();
    if (!to.includes(TARGET_INBOX) && !cc.includes(TARGET_INBOX)) {
      throw new Error("Forbidden");
    }
    const body = extractBody(m.payload);
    return {
      id: m.id,
      threadId: m.threadId,
      snippet: m.snippet ?? "",
      internalDate: m.internalDate ?? "",
      from: headerValue(hs, "From"),
      to: headerValue(hs, "To"),
      cc: headerValue(hs, "Cc"),
      subject: headerValue(hs, "Subject"),
      date: headerValue(hs, "Date"),
      bodyText: body.text,
      bodyHtml: body.html,
      bodyTextClean: stripQuotedText(body.text),
      bodyHtmlClean: stripQuotedHtml(body.html),
    };
  });

export const getGmailThread = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ threadId: z.string().min(1) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const r = await fetch(`${GATEWAY}/users/me/threads/${data.threadId}?format=full`, {
      headers: gwHeaders(),
    });
    if (!r.ok) {
      const body = await r.text();
      throw new Error(`gmail_thread_failed_${r.status}:${body.slice(0, 200)}`);
    }
    const t = (await r.json()) as {
      id: string;
      messages?: Array<{
        id: string;
        internalDate?: string;
        snippet?: string;
        labelIds?: string[];
        payload?: GmailPart & { headers?: Array<{ name: string; value: string }> };
      }>;
    };
    const messages = (t.messages ?? []).map((m) => {
      const hs = m.payload?.headers;
      const body = extractBody(m.payload);
      const isFromUs = (m.labelIds ?? []).includes("SENT");
      return {
        id: m.id,
        internalDate: m.internalDate ?? "",
        snippet: m.snippet ?? "",
        from: headerValue(hs, "From"),
        to: headerValue(hs, "To"),
        subject: headerValue(hs, "Subject"),
        date: headerValue(hs, "Date"),
        isFromUs,
        bodyTextClean: stripQuotedText(body.text),
        bodyHtmlClean: stripQuotedHtml(body.html),
      };
    });
    // Guardrail: ensure thread touches our inbox
    const touches = messages.some((m) =>
      (m.to + " " + m.from).toLowerCase().includes(TARGET_INBOX),
    );
    if (!touches) throw new Error("Forbidden");
    return { id: t.id, messages };
  });


function encodeBase64Url(input: string): string {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const B = (globalThis as any).Buffer;
  const b64 = B
    ? B.from(input, "utf-8").toString("base64")
    : btoa(unescape(encodeURIComponent(input)));
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// L4: header injection — CR/LF (and NUL) must never reach raw MIME, or a
// crafted value could smuggle extra headers into the sent email.
function headerSafe(value: string): string {
  return value.replace(/[\r\n\u0000]/g, " ");
}

function buildRawReply(opts: {
  to: string;
  from: string;
  subject: string;
  body: string;
  inReplyTo?: string;
  references?: string;
}): string {
  const headers = [
    `To: ${headerSafe(opts.to)}`,
    `From: ${headerSafe(opts.from)}`,
    `Subject: ${headerSafe(opts.subject)}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: 7bit",
  ];
  if (opts.inReplyTo) headers.push(`In-Reply-To: ${headerSafe(opts.inReplyTo)}`);
  if (opts.references) headers.push(`References: ${headerSafe(opts.references)}`);
  const msg = headers.join("\r\n") + "\r\n\r\n" + opts.body;
  return encodeBase64Url(msg);
}

export const sendGmailReply = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        threadId: z.string().min(1),
        inReplyToMessageId: z.string().min(1),
        body: z.string().min(1),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    // Fetch original message to obtain Message-ID, Subject, From, References
    const r = await fetch(
      `${GATEWAY}/users/me/messages/${data.inReplyToMessageId}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Message-ID&metadataHeaders=References&metadataHeaders=To`,
      { headers: gwHeaders() },
    );
    if (!r.ok) {
      const b = await r.text();
      throw new Error(`gmail_meta_failed_${r.status}:${b.slice(0, 200)}`);
    }
    const m = (await r.json()) as {
      threadId: string;
      payload?: { headers?: Array<{ name: string; value: string }> };
    };
    if (m.threadId !== data.threadId) throw new Error("thread_mismatch");
    const hs = m.payload?.headers;
    const origFrom = headerValue(hs, "From");
    const origSubject = headerValue(hs, "Subject");
    const origMsgId = headerValue(hs, "Message-ID") || headerValue(hs, "Message-Id");
    const origRefs = headerValue(hs, "References");
    const origTo = headerValue(hs, "To").toLowerCase();
    if (!origTo.includes(TARGET_INBOX)) throw new Error("Forbidden");

    // Parse recipient email from original From
    const m1 = origFrom.match(/<([^>]+)>/);
    const toEmail = (m1 ? m1[1] : origFrom).trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) throw new Error("bad_recipient");

    const subject = origSubject.toLowerCase().startsWith("re:")
      ? origSubject
      : `Re: ${origSubject || "(no subject)"}`;
    const references = origRefs ? `${origRefs} ${origMsgId}`.trim() : origMsgId;

    const raw = buildRawReply({
      to: toEmail,
      from: TARGET_INBOX,
      subject,
      body: data.body,
      inReplyTo: origMsgId || undefined,
      references: references || undefined,
    });

    const sendRes = await fetch(`${GATEWAY}/users/me/messages/send`, {
      method: "POST",
      headers: { ...gwHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ raw, threadId: data.threadId }),
    });
    if (!sendRes.ok) {
      const b = await sendRes.text();
      throw new Error(`gmail_send_failed_${sendRes.status}:${b.slice(0, 200)}`);
    }
    const sent = (await sendRes.json()) as { id: string; threadId: string };
    return { id: sent.id, threadId: sent.threadId };
  });
