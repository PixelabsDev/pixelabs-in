import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { listGmailInbox, getGmailThread, sendGmailReply } from "@/lib/gmail.functions";
import { useQueryClient } from "@tanstack/react-query";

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
  const getThread = useServerFn(getGmailThread);
  const sendReply = useServerFn(sendGmailReply);
  const qc = useQueryClient();
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState("");
  const [replySubject, setReplySubject] = useState("");
  const [sending, setSending] = useState(false);

  const listQ = useQuery({
    queryKey: ["admin-gmail-inbox"],
    queryFn: () => list({ data: {} }),
    staleTime: 30_000,
  });

  const threadQ = useQuery({
    queryKey: ["admin-gmail-thread", selectedThreadId],
    queryFn: () => getThread({ data: { threadId: selectedThreadId! } }),
    enabled: !!selectedThreadId,
  });

  // Most recent incoming message in thread (for reply target)
  const lastIncoming = useMemo(() => {
    if (!threadQ.data) return null;
    const incoming = threadQ.data.messages.filter((m) => !m.isFromUs);
    return incoming[incoming.length - 1] ?? threadQ.data.messages[threadQ.data.messages.length - 1] ?? null;
  }, [threadQ.data]);

  const sender = lastIncoming ? parseEmailAddress(lastIncoming.from) : null;
  const threadSubject = threadQ.data?.messages[0]?.subject ?? "";

  useEffect(() => {
    if (threadSubject) {
      setReplySubject(threadSubject.toLowerCase().startsWith("re:") ? threadSubject : `Re: ${threadSubject}`);
      setReplyBody("");
    }
  }, [threadSubject, selectedThreadId]);

  async function handleSendReply() {
    if (!sender) { toast.error("Could not parse sender email"); return; }
    if (!lastIncoming || !selectedThreadId) { toast.error("No message to reply to"); return; }
    if (!replyBody.trim()) { toast.error("Message required hai"); return; }
    setSending(true);
    try {
      await sendReply({
        data: {
          threadId: selectedThreadId,
          inReplyToMessageId: lastIncoming.id,
          body: replyBody.trim(),
        },
      });
      toast.success(`Reply sent from hello@pixelabs.in to ${sender.email}`);
      setReplyBody("");
      qc.invalidateQueries({ queryKey: ["admin-gmail-thread", selectedThreadId] });
      qc.invalidateQueries({ queryKey: ["admin-gmail-inbox"] });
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
            Showing emails sent to <span className="font-mono">hello@pixelabs.in</span>.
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
          <ul className="divide-y divide-border rounded-md border border-border max-h-[75vh] overflow-y-auto">
            {listQ.data.messages.length === 0 && (
              <li className="p-4 text-sm text-muted-foreground">No emails found.</li>
            )}
            {listQ.data.messages.map((m) => (
              <li key={m.id}>
                <button
                  onClick={() => setSelectedThreadId(m.threadId)}
                  className={`block w-full px-3 py-2 text-left hover:bg-muted ${
                    selectedThreadId === m.threadId ? "bg-muted" : ""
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
            {!selectedThreadId && (
              <p className="text-sm text-muted-foreground">Select a conversation to read.</p>
            )}
            {selectedThreadId && threadQ.isLoading && (
              <p className="text-sm text-muted-foreground">Loading conversation…</p>
            )}
            {selectedThreadId && threadQ.error && (
              <p className="text-sm text-destructive">
                Failed to load: {(threadQ.error as Error).message}
              </p>
            )}
            {threadQ.data && (
              <article className="space-y-4">
                <header className="border-b border-border pb-3">
                  <h3 className="font-display text-lg font-semibold">
                    {threadSubject || "(no subject)"}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {threadQ.data.messages.length} message{threadQ.data.messages.length === 1 ? "" : "s"} in this thread
                  </p>
                </header>

                <div className="space-y-3">
                  {threadQ.data.messages.map((m) => {
                    const isUs = m.isFromUs;
                    return (
                      <div
                        key={m.id}
                        className={`rounded-md border p-3 ${
                          isUs
                            ? "border-primary/30 bg-primary/5 ml-6"
                            : "border-border bg-background mr-6"
                        }`}
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border/60 pb-2 mb-2">
                          <div className="text-xs">
                            <span className={`font-medium ${isUs ? "text-primary" : ""}`}>
                              {isUs ? "You" : m.from || "(unknown)"}
                            </span>
                            {!isUs && (
                              <span className="text-muted-foreground"> → {m.to}</span>
                            )}
                          </div>
                          <span className="text-xs text-muted-foreground">
                            {formatDate(m.internalDate) || m.date}
                          </span>
                        </div>
                        {m.bodyHtmlClean ? (
                          <iframe
                            title={`Email ${m.id}`}
                            sandbox=""
                            srcDoc={m.bodyHtmlClean}
                            className="h-[40vh] w-full rounded border border-border bg-white"
                          />
                        ) : (
                          <pre className="whitespace-pre-wrap break-words text-sm text-foreground">
                            {m.bodyTextClean || m.snippet}
                          </pre>
                        )}
                      </div>
                    );
                  })}
                </div>

                <section className="space-y-2 rounded-md border border-border bg-muted/30 p-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold">Reply</h4>
                    <span className="text-xs text-muted-foreground">
                      {sender ? `To: ${sender.email}` : "No recipient"}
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
                      Reply is sent from notify.pixelabs.in (no-reply), not your Gmail.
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
