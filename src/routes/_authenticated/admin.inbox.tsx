import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { listGmailInbox, getGmailMessage, getGmailThread } from "@/lib/gmail.functions";
import { adminSendCustomEmail } from "@/lib/admin.functions";

export const Route = createFileRoute("/_authenticated/admin/inbox")({
  component: AdminInbox,
});

function parseEmailAddress(from: string): { name: string; email: string } | null {
  if (!from) return null;
  const m = from.match(/^\s*(?:"?([^"<]*?)"?\s*)?<([^>]+)>\s*$/);
  if (m) return { name: (m[1] || "").trim(), email: m[2].trim() };
  const bare = from.trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(bare)) return { name: "", email: bare };
  return null;
}


function formatDate(internalDate: string) {
  if (!internalDate) return "";
  const ms = Number(internalDate);
  if (!Number.isFinite(ms)) return "";
  return new Date(ms).toLocaleString();
}

function AdminInbox() {
  const navigate = useNavigate();
  const list = useServerFn(listGmailInbox);
  const get = useServerFn(getGmailMessage);
  const sendReply = useServerFn(adminSendCustomEmail);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState("");
  const [replySubject, setReplySubject] = useState("");
  const [sending, setSending] = useState(false);

  const listQ = useQuery({
    queryKey: ["admin-gmail-inbox"],
    queryFn: () => list({ data: {} }),
    staleTime: 30_000,
  });

  const msgQ = useQuery({
    queryKey: ["admin-gmail-message", selectedId],
    queryFn: () => get({ data: { id: selectedId! } }),
    enabled: !!selectedId,
  });

  // Prefill reply subject when message loads
  useEffect(() => {
    if (msgQ.data) {
      const subj = msgQ.data.subject || "";
      setReplySubject(subj.toLowerCase().startsWith("re:") ? subj : `Re: ${subj}`);
      setReplyBody("");
    }
  }, [msgQ.data]);

  const sender = msgQ.data ? parseEmailAddress(msgQ.data.from) : null;

  async function handleSendReply() {
    if (!sender) {
      toast.error("Could not parse sender email");
      return;
    }
    if (!replySubject.trim() || !replyBody.trim()) {
      toast.error("Subject aur message dono required hain");
      return;
    }
    setSending(true);
    try {
      await sendReply({
        data: {
          recipientEmail: sender.email,
          subject: replySubject.trim(),
          body: replyBody.trim(),
        },
      });
      toast.success(`Reply sent to ${sender.email}`);
      setReplyBody("");
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to send reply");
    } finally {
      setSending(false);
    }
  }


  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-xl font-semibold">Gmail inbox</h2>
          <p className="text-sm text-muted-foreground">
            Showing emails sent to <span className="font-mono">hello@pixelabs.in</span>. Read-only.
          </p>
        </div>
        <button
          onClick={() => listQ.refetch()}
          className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted"
        >
          Refresh
        </button>
      </div>

      {listQ.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
      {listQ.error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
          Failed to load inbox: {(listQ.error as Error).message}
        </div>
      )}

      {listQ.data && (
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <ul className="divide-y divide-border rounded-md border border-border">
            {listQ.data.messages.length === 0 && (
              <li className="p-4 text-sm text-muted-foreground">No emails found.</li>
            )}
            {listQ.data.messages.map((m) => (
              <li key={m.id}>
                <button
                  onClick={() => setSelectedId(m.id)}
                  className={`block w-full px-3 py-2 text-left hover:bg-muted ${
                    selectedId === m.id ? "bg-muted" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`truncate text-sm ${m.isUnread ? "font-semibold" : ""}`}>
                      {m.from || "(unknown sender)"}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {formatDate(m.internalDate)}
                    </span>
                  </div>
                  <div className={`truncate text-sm ${m.isUnread ? "font-medium" : ""}`}>
                    {m.subject || "(no subject)"}
                  </div>
                  <div className="truncate text-xs text-muted-foreground">{m.snippet}</div>
                </button>
              </li>
            ))}
          </ul>

          <div className="rounded-md border border-border p-4">
            {!selectedId && (
              <p className="text-sm text-muted-foreground">Select a message to read.</p>
            )}
            {selectedId && msgQ.isLoading && (
              <p className="text-sm text-muted-foreground">Loading message…</p>
            )}
            {selectedId && msgQ.error && (
              <p className="text-sm text-destructive">
                Failed to load: {(msgQ.error as Error).message}
              </p>
            )}
            {msgQ.data && (
              <article className="space-y-3">
                <header className="space-y-1 border-b border-border pb-3">
                  <h3 className="font-display text-lg font-semibold">
                    {msgQ.data.subject || "(no subject)"}
                  </h3>
                  <div className="text-xs text-muted-foreground">
                    <div><span className="font-medium">From:</span> {msgQ.data.from}</div>
                    <div><span className="font-medium">To:</span> {msgQ.data.to}</div>
                    {msgQ.data.cc && (
                      <div><span className="font-medium">Cc:</span> {msgQ.data.cc}</div>
                    )}
                    <div><span className="font-medium">Date:</span> {msgQ.data.date}</div>
                  </div>
                </header>
                {msgQ.data.bodyHtml ? (
                  <iframe
                    title="Email body"
                    sandbox=""
                    srcDoc={msgQ.data.bodyHtml}
                    className="h-[60vh] w-full rounded border border-border bg-white"
                  />
                ) : (
                  <pre className="whitespace-pre-wrap break-words text-sm">
                    {msgQ.data.bodyText || msgQ.data.snippet}
                  </pre>
                )}
                <section className="space-y-2 rounded-md border border-border bg-muted/30 p-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold">Reply</h4>
                    <span className="text-xs text-muted-foreground">
                      {sender ? `To: ${sender.email}` : "Sender unparseable"}
                    </span>
                  </div>
                  <input
                    type="text"
                    value={replySubject}
                    onChange={(e) => setReplySubject(e.target.value)}
                    placeholder="Subject"
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                    disabled={sending || !sender}
                  />
                  <textarea
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder="Type your reply…"
                    rows={6}
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                    disabled={sending || !sender}
                  />
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-muted-foreground">
                      Reply will be sent from the site's no-reply address (notify.pixelabs.in), not your Gmail.
                    </p>
                    <button
                      onClick={handleSendReply}
                      disabled={sending || !sender || !replyBody.trim() || !replySubject.trim()}
                      className="shrink-0 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                    >
                      {sending ? "Sending…" : "Send reply"}
                    </button>
                  </div>
                </section>

              </article>
            )}
          </div>
        </div>
      )}

      <button
        onClick={() => navigate({ to: "/admin" })}
        className="text-sm text-muted-foreground hover:text-foreground"
      >
        ← Back to admin
      </button>
    </div>
  );
}
