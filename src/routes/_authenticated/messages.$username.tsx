import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import {
  ArrowLeft,
  Loader2,
  Lock,
  MoreHorizontal,
  Paperclip,
  Phone,
  SendHorizonal,
  Video as VideoIcon,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/shell/AppShell";
import { Avatar } from "@/components/Avatar";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/lib/useAuth";
import { cn } from "@/lib/utils";
import { deleteDirectMessage, getConversation, sendDirectMessage } from "@/lib/messages.functions";
import { decryptFromPeer, encryptForPeer } from "@/lib/e2ee";
import { uploadEncryptedAttachment } from "@/lib/dm-attachments";
import { DmAttachment } from "@/components/DmAttachment";
import { useDmIdentity } from "@/lib/useDmIdentity";
import { useCall, type CallPeer } from "@/components/CallProvider";
import type { DMPartner } from "@/lib/messages.functions";


function callPeer(p: DMPartner): CallPeer {
  return { id: p.id, name: p.display_name ?? p.username ?? "Writer", avatar: p.avatar_url };
}

function MessageMenu({ messageId, mine, onDone }: { messageId: string; mine: boolean; onDone: () => void }) {
  const [busy, setBusy] = useState(false);

  async function remove(scope: "me" | "everyone") {
    setBusy(true);
    try {
      await deleteDirectMessage({ data: { messageId, scope } });
      onDone();
      toast.success(scope === "everyone" ? "Deleted for everyone" : "Deleted for you");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete the message.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          disabled={busy}
          aria-label="Message options"
          title="Delete message"
          className="h-8 w-8 shrink-0 rounded-full border border-border bg-card text-muted-foreground shadow-sm"
        >
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={mine ? "start" : "end"}>
        <DropdownMenuItem className="cursor-pointer" onSelect={() => void remove("me")}>Delete for me</DropdownMenuItem>
        {mine && (
          <DropdownMenuItem className="cursor-pointer text-destructive" onSelect={() => void remove("everyone")}>
            Delete for everyone
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export const Route = createFileRoute("/_authenticated/messages/$username")({
  head: ({ params }) => ({
    meta: [
      { title: `Chat with @${params.username} — Pixelabs.in` },
      { name: "description", content: `Private encrypted conversation with @${params.username} on Pixelabs.in.` },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: `Chat with @${params.username} — Pixelabs.in` },
      { property: "og:description", content: "Private encrypted conversation on Pixelabs.in." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ChatPage,
});

function ChatPage() {
  const { username } = Route.useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [plain, setPlain] = useState<Record<string, string | null>>({});
  useDmIdentity();
  const call = useCall();
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const thread = useQuery({
    queryKey: ["dm", "thread", username],
    queryFn: () => getConversation({ data: { username } }),
    refetchInterval: 15000,
  });

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ["dm"] });
  }


  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [thread.data?.messages.length]);

  const partnerKey = thread.data?.partnerPublicKey ?? null;

  useEffect(() => {
    const messages = thread.data?.messages;
    if (!messages) return;
    let cancelled = false;
    (async () => {
      const entries = await Promise.all(
        messages.map(async (m) => {
          if (!m.e2ee) return [m.id, m.body] as const;
          return [m.id, await decryptFromPeer(partnerKey, m.ciphertext, m.iv)] as const;
        }),
      );
      if (!cancelled) setPlain(Object.fromEntries(entries));
    })();
    return () => {
      cancelled = true;
    };
  }, [thread.data?.messages, partnerKey]);

  async function send() {
    const partner = thread.data?.partner;
    if (!partner || (!body.trim() && !file)) return;
    if (!partnerKey) {
      toast.error("This person hasn't set up encrypted messaging yet. Ask them to open Messages once.");
      return;
    }
    setSending(true);
    try {
      const attachment = file ? await uploadEncryptedAttachment(file, partnerKey, partner.id) : null;
      const { ciphertext, iv } = await encryptForPeer(partnerKey, body.trim());
      await sendDirectMessage({ data: { recipientId: partner.id, ciphertext, iv, attachment } });
      setBody("");
      setFile(null);
      if (fileRef.current) fileRef.current.value = "";
      await queryClient.invalidateQueries({ queryKey: ["dm"] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not send the message.");
    } finally {
      setSending(false);
    }
  }


  const partner = thread.data?.partner ?? null;

  return (
    <AppShell>
      <button
        type="button"
        onClick={() => navigate({ to: "/messages" })}
        className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> All messages
      </button>

      {thread.isPending && <div className="h-40 animate-pulse rounded-2xl border border-border bg-card" />}
      {thread.data && !partner && (
        <p className="py-12 text-center text-sm text-muted-foreground">This profile is unavailable.</p>
      )}

      {partner && (
        <>
          <header className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3">
            <Avatar profile={partner} className="h-10 w-10 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1 truncate text-sm font-semibold">
                {partner.display_name ?? "Writer"}
                {partner.verified && <VerifiedBadge />}
              </p>
              {partner.username && (
                <Link
                  to="/u/$username"
                  params={{ username: partner.username }}
                  search={{ tab: undefined }}
                  className="truncate text-xs text-muted-foreground hover:underline"
                >
                  @{partner.username}
                </Link>
              )}
            </div>
            {thread.data?.canMessage && (
              <>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Voice call ${partner.display_name ?? "user"}`}
                  className="shrink-0 rounded-full"
                  onClick={() => call.startCall(callPeer(partner), false)}
                >
                  <Phone className="h-4 w-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Video call ${partner.display_name ?? "user"}`}
                  className="shrink-0 rounded-full"
                  onClick={() => call.startCall(callPeer(partner), true)}
                >
                  <VideoIcon className="h-4 w-4" />
                </Button>
              </>
            )}
            <Lock className="h-4 w-4 shrink-0 text-muted-foreground" />
          </header>

          <p className="mx-auto mt-3 flex max-w-md items-center justify-center gap-1.5 rounded-xl bg-muted/60 px-3 py-2 text-center text-[0.7rem] leading-snug text-muted-foreground">
            <Lock className="h-3 w-3 shrink-0" />
            Messages and calls in this chat are end-to-end encrypted. No one outside this chat, not even Pixelabs, can read or listen to them.
          </p>

          <div className="mt-4 space-y-2">
            {thread.data?.messages.length === 0 && (
              <p className="rounded-2xl border border-dashed border-border py-12 text-center text-sm text-muted-foreground">
                No messages yet. Say hello.
              </p>
            )}
            {thread.data?.messages.map((m) => {
              const mine = m.sender_id === user?.id;
              return (
                <div key={m.id} className={cn("group flex items-center gap-1", mine ? "justify-end" : "justify-start")}>
                  {mine && !m.deleted && <MessageMenu messageId={m.id} mine onDone={refresh} />}
                  <div
                    className={cn(
                      "max-w-[80%] rounded-2xl px-3 py-2 text-sm",
                      m.deleted
                        ? "border border-dashed border-border text-muted-foreground italic"
                        : mine
                          ? "bg-primary text-primary-foreground"
                          : "border border-border bg-card",
                    )}
                  >
                    {m.attachment && (
                      <div className="mb-1.5">
                        <DmAttachment
                          messageId={m.id}
                          attachment={m.attachment}
                          partnerKey={partnerKey}
                          mine={mine}
                        />
                      </div>
                    )}
                    {(m.deleted || plain[m.id] || !m.attachment) && (
                      <p className="whitespace-pre-wrap leading-relaxed">
                        {m.deleted
                          ? "This message was deleted"
                          : (plain[m.id] ??
                            (m.e2ee
                              ? "🔒 This message can only be read on the device it was sent to."
                              : m.body))}
                      </p>
                    )}
                    <p
                      className={cn(
                        "mt-1 text-[0.6rem]",
                        mine && !m.deleted ? "text-primary-foreground/70" : "text-muted-foreground",
                      )}
                    >
                      {format(new Date(m.created_at), "d MMM, HH:mm")}
                    </p>
                  </div>
                  {!mine && !m.deleted && <MessageMenu messageId={m.id} mine={false} onDone={refresh} />}
                </div>
              );
            })}
            <div ref={endRef} />
          </div>


          {thread.data?.canMessage ? (
            <div className="sticky bottom-20 mt-4 rounded-2xl border border-border bg-card p-2 lg:bottom-4">
              {file && (
                <div className="mb-2 flex items-center gap-2 rounded-xl bg-muted/60 px-2.5 py-1.5 text-xs">
                  <Paperclip className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{file.name}</span>
                  <button
                    type="button"
                    aria-label="Remove attachment"
                    className="text-muted-foreground hover:text-foreground"
                    onClick={() => {
                      setFile(null);
                      if (fileRef.current) fileRef.current.value = "";
                    }}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              <div className="flex items-end gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  className="hidden"
                  accept="image/*,video/*,audio/*,application/pdf,.pdf,.doc,.docx,.txt,.zip"
                  onChange={(e) => {
                    const picked = e.target.files?.[0] ?? null;
                    if (picked && picked.size > 50 * 1024 * 1024) {
                      toast.error("File is too large (max 50 MB).");
                      e.target.value = "";
                      return;
                    }
                    setFile(picked);
                  }}
                />
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Attach a file"
                  className="shrink-0 rounded-xl"
                  onClick={() => fileRef.current?.click()}
                  disabled={sending}
                >
                  <Paperclip className="h-4 w-4" />
                </Button>
                <Textarea
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Write an encrypted message…"
                  rows={1}
                  className="min-h-[42px] resize-none border-0 bg-transparent focus-visible:ring-0"
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                />
                <Button
                  size="icon"
                  className="shrink-0 rounded-xl"
                  onClick={send}
                  disabled={sending || (!body.trim() && !file)}
                >
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <SendHorizonal className="h-4 w-4" />}
                </Button>
              </div>
            </div>
          ) : (

            <p className="mt-4 rounded-2xl border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
              You can message each other only when you both follow one another.
            </p>
          )}
        </>
      )}
    </AppShell>
  );
}
