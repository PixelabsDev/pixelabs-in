import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import {
  ArrowLeft,
  CheckCheck,
  Loader2,
  Lock,
  MoreHorizontal,
  Paperclip,
  Phone,
  SendHorizontal,
  Video as VideoIcon,
  X,
} from "lucide-react";
import { toast } from "sonner";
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
import { deleteDirectMessage, getConversation, sendDirectMessage } from "@/lib/messages-api";
import { decryptFromPeer, encryptForPeer } from "@/lib/e2ee";
import { uploadEncryptedAttachment } from "@/lib/dm-attachments";
import { DmAttachment } from "@/components/DmAttachment";
import { useDmIdentity } from "@/lib/useDmIdentity";
import { useCall, type CallPeer } from "@/lib/call-context";
import { supabase } from "@/integrations/supabase/client";
import type { DMPartner } from "@/lib/messages-api";

function callPeer(p: DMPartner): CallPeer {
  return { id: p.id, name: p.display_name ?? p.username ?? "Writer", avatar: p.avatar_url };
}

function MessageMenu({
  messageId,
  mine,
  deleted = false,
  onDone,
}: {
  messageId: string;
  mine: boolean;
  /** A tombstone ("This message was deleted") can be cleared from your own view. */
  deleted?: boolean;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);

  async function remove(scope: "me" | "everyone") {
    setBusy(true);
    try {
      await deleteDirectMessage({ messageId, scope });
      onDone();
      toast.success(
        deleted
          ? "Removed from your chat"
          : scope === "everyone"
            ? "Deleted for everyone"
            : "Deleted for you",
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete the message.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={busy}
          aria-label="Message options"
          className="opacity-100 md:opacity-0 transition-opacity group-hover:opacity-100 text-muted-foreground hover:bg-muted hover:text-foreground p-1"
        >
          <MoreHorizontal className="h-3.5 w-3.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={mine ? "start" : "end"}>
        {deleted ? (
          <DropdownMenuItem className="cursor-pointer" onSelect={() => void remove("me")}>
            Remove from chat
          </DropdownMenuItem>
        ) : (
          <>
            <DropdownMenuItem className="cursor-pointer" onSelect={() => void remove("me")}>
              Delete for me
            </DropdownMenuItem>
            {mine && (
              <DropdownMenuItem
                className="cursor-pointer text-destructive"
                onSelect={() => void remove("everyone")}
              >
                Delete for everyone
              </DropdownMenuItem>
            )}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export const Route = createFileRoute("/_authenticated/messages/$username")({
  head: ({ params }) => ({
    meta: [
      { title: `Chat with @${params.username} — Pixelabs.in` },
      {
        name: "description",
        content: `Private encrypted conversation with @${params.username} on Pixelabs.in.`,
      },
      { name: "robots", content: "noindex" },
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
  const dmIdentity = useDmIdentity(user?.id ?? null);
  const call = useCall();
  const sendingRef = useRef(false);
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const thread = useQuery({
    queryKey: ["dm", user?.id, "thread", username],
    queryFn: () => getConversation(username),
    refetchInterval: 30000,
    enabled: !!user?.id,
  });

  // Supabase Realtime: instant refresh on new messages
  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`dm:${username}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "direct_messages",
          filter: `recipient_id=eq.${user.id}`,
        },
        () => {
          void queryClient.invalidateQueries({ queryKey: ["dm", user.id, "thread", username] });
          void queryClient.invalidateQueries({ queryKey: ["dm", user.id, "conversations"] });
        },
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "direct_messages",
          filter: `sender_id=eq.${user.id}`,
        },
        () => {
          void queryClient.invalidateQueries({ queryKey: ["dm", user.id, "thread", username] });
          void queryClient.invalidateQueries({ queryKey: ["dm", user.id, "conversations"] });
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user, username, queryClient]);

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ["dm", user?.id] });
  }

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [thread.data?.messages.length, plain]);

  const partnerKey = thread.data?.partnerPublicKey ?? null;

  useEffect(() => {
    setPlain({});
  }, [user?.id, username]);

  // Decrypt E2EE messages
  useEffect(() => {
    const messages = thread.data?.messages;
    if (!messages) return;
    let canceled = false;
    (async () => {
      const entries = await Promise.all(
        messages.map(async (m) => {
          if (!m.e2ee) return [m.id, m.body] as const;
          return [
            m.id,
            user?.id ? await decryptFromPeer(user.id, partnerKey, m.ciphertext, m.iv) : null,
          ] as const;
        }),
      );
      if (!canceled) setPlain(Object.fromEntries(entries));
    })();
    return () => {
      canceled = true;
    };
  }, [thread.data?.messages, partnerKey, user?.id]);

  async function setUpHere() {
    const ok = window.confirm(
      "Set up encrypted messaging on this device?\n\n" +
        "Messages that were encrypted to your other device's key cannot be read here, and your " +
        "other device will not receive new messages until it is set up again.",
    );
    if (!ok) return;
    try {
      await dmIdentity.setUpOnThisDevice();
      toast.success("Encrypted messaging is set up on this device.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not set up messaging here.");
    }
  }

  async function send() {
    if (sendingRef.current) return;
    const partner = thread.data?.partner;
    if (!partner || (!body.trim() && !file)) return;
    if (!user?.id || !dmIdentity.ready) {
      toast.error(
        dmIdentity.needsDeviceSetup
          ? "Messaging is set up on another device — use \u201cSet up on this device\u201d below to message from here."
          : (dmIdentity.error ??
              "Your encrypted messaging key is still loading. Please try again."),
      );
      return;
    }
    if (!partnerKey) {
      toast.error(
        "This person hasn't set up encrypted messaging yet. Ask them to open Messages once.",
      );
      return;
    }
    sendingRef.current = true;
    setSending(true);
    try {
      const attachment = file ? await uploadEncryptedAttachment(file, partnerKey, user.id) : null;
      const { ciphertext, iv } = await encryptForPeer(user.id, partnerKey, body.trim());
      await sendDirectMessage({ recipientId: partner.id, ciphertext, iv, attachment });
      setBody("");
      setFile(null);
      if (fileRef.current) fileRef.current.value = "";
      await queryClient.invalidateQueries({ queryKey: ["dm", user.id] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not send the message.");
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  const partner = thread.data?.partner ?? null;
  const messages = thread.data?.messages ?? [];
  const canMessage = thread.data?.canMessage ?? false;

  // Group messages by date for separators
  const grouped: { date: string; items: typeof messages }[] = [];
  for (const m of messages) {
    const d = format(new Date(m.created_at), "d MMM yyyy");
    const last = grouped[grouped.length - 1];
    if (last && last.date === d) last.items.push(m);
    else grouped.push({ date: d, items: [m] });
  }

  return (
    <div className="mx-auto flex h-[calc(100dvh-130px)] w-full max-w-2xl flex-col overflow-hidden lg:h-[calc(100dvh-90px)]">
      {/* Chat Header */}
      <header className="sticky top-0 z-20 flex items-center gap-2 border-b border-border bg-card/95 px-3 py-2.5 backdrop-blur-md">
        <button
          type="button"
          onClick={() => navigate({ to: "/messages" })}
          aria-label="Back to messages"
          className="shrink-0 rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        {partner && <Avatar profile={partner} className="h-9 w-9 shrink-0" />}
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1 truncate text-sm font-semibold">
            {partner?.display_name ?? "Writer"}
            {partner?.verified && <VerifiedBadge />}
          </p>
          {partner?.username && (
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
        {/* Call buttons — only show when mutual follow (canMessage) */}
        {partner && canMessage && (
          <>
            <Button
              size="icon"
              variant="ghost"
              aria-label={`Voice call ${partner.display_name ?? "user"}`}
              className="shrink-0 rounded-full"
              onClick={() => call.startCall(callPeer(partner), false)}
            >
              <Phone className="h-[18px] w-[18px]" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              aria-label={`Video call ${partner.display_name ?? "user"}`}
              className="shrink-0 rounded-full"
              onClick={() => call.startCall(callPeer(partner), true)}
            >
              <VideoIcon className="h-[18px] w-[18px]" />
            </Button>
          </>
        )}
        <Lock className="h-4 w-4 shrink-0 text-emerald-500" />
      </header>

      {/* Scrollable Messages */}
      <div className="flex-1 overflow-y-auto px-3 py-4">
        {/* Encryption notice */}
        <div className="mx-auto mb-4 flex max-w-sm items-center justify-center gap-1.5 rounded-xl bg-muted/50 px-3 py-2 text-center text-[0.7rem] leading-snug text-muted-foreground">
          <Lock className="h-3 w-3 shrink-0 text-emerald-500" />
          Messages and calls are end-to-end encrypted. No one outside this chat, not even Pixelabs,
          can read or listen.
        </div>

        {thread.isPending && (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        )}

        {thread.isError && (
          <div className="flex flex-col items-center justify-center py-8 text-center">
            <p className="text-sm text-muted-foreground">Could not load conversation.</p>
            <Button variant="outline" size="sm" className="mt-2" onClick={() => refresh()}>
              Try again
            </Button>
          </div>
        )}

        {thread.data && !partner && (
          <p className="py-12 text-center text-sm text-muted-foreground">
            This profile is unavailable.
          </p>
        )}

        {messages.length === 0 && partner && !thread.isPending && (
          <p className="rounded-2xl border border-dashed border-border py-12 text-center text-sm text-muted-foreground">
            No messages yet. Say hello 👋
          </p>
        )}

        {grouped.map((group) => (
          <div key={group.date}>
            {/* Date separator */}
            <div className="mx-auto my-3 w-fit rounded-full bg-muted/60 px-3 py-1 text-[0.65rem] font-medium text-muted-foreground">
              {group.date}
            </div>
            {group.items.map((m) => {
              const mine = m.sender_id === user?.id;
              return (
                <div
                  key={m.id}
                  className={cn(
                    "group mb-1.5 flex items-end gap-1",
                    mine ? "justify-end" : "justify-start",
                  )}
                >
                  {!mine && !m.deleted && (
                    <MessageMenu
                      messageId={m.id}
                      mine={false}
                      deleted={m.deleted}
                      onDone={refresh}
                    />
                  )}
                  <div
                    className={cn(
                      "relative max-w-[78%] rounded-2xl px-3 py-2 text-sm shadow-sm",
                      m.deleted
                        ? "border border-dashed border-border text-muted-foreground italic"
                        : mine
                          ? "rounded-br-md bg-primary text-primary-foreground"
                          : "rounded-bl-md border border-border bg-card",
                    )}
                  >
                    {m.attachment && (
                      <div className="mb-1.5">
                        <DmAttachment
                          messageId={m.id}
                          attachment={m.attachment}
                          partnerKey={partnerKey}
                          accountId={user?.id ?? null}
                          mine={mine}
                        />
                      </div>
                    )}
                    {(m.deleted || plain[m.id] || !m.attachment) && (
                      <p className="whitespace-pre-wrap break-words leading-relaxed">
                        {m.deleted
                          ? "This message was deleted"
                          : (plain[m.id] ??
                            (m.e2ee
                              ? "🔒 Can't decrypt on this device. Its key may be saved on another device or may have changed."
                              : m.body))}
                      </p>
                    )}
                    <div
                      className={cn(
                        "mt-0.5 flex items-center gap-1 text-[0.6rem]",
                        mine && !m.deleted ? "text-primary-foreground/60" : "text-muted-foreground",
                      )}
                    >
                      {format(new Date(m.created_at), "HH:mm")}
                      {mine && !m.deleted && <CheckCheck className="h-3 w-3" />}
                    </div>
                  </div>
                  {(mine || m.deleted) && (
                    <MessageMenu
                      messageId={m.id}
                      mine={mine}
                      deleted={m.deleted}
                      onDone={refresh}
                    />
                  )}
                </div>
              );
            })}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {/* Input Bar */}
      <div className="border-t border-border bg-card px-2 py-2">
        {!canMessage && partner && (
          <p className="mb-1.5 text-center text-[0.7rem] text-muted-foreground">
            You can message each other only when you both follow one another.
          </p>
        )}
        {dmIdentity.needsDeviceSetup && (
          <p className="mb-1.5 text-center text-[0.7rem] text-muted-foreground">
            Messaging was set up on another device.{" "}
            <button
              type="button"
              className="underline underline-offset-2 hover:text-foreground"
              onClick={() => void setUpHere()}
            >
              Set up on this device
            </button>
          </p>
        )}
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
            className="shrink-0 rounded-full"
            onClick={() => fileRef.current?.click()}
            disabled={sending || !canMessage}
          >
            <Paperclip className="h-5 w-5 text-muted-foreground" />
          </Button>
          <Textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={canMessage ? "Type a message…" : "Follow each other to start messaging…"}
            rows={1}
            disabled={!canMessage}
            className="min-h-[40px] flex-1 resize-none rounded-full border-border bg-background px-4 py-2 text-sm focus-visible:ring-1 disabled:opacity-50"
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && canMessage) {
                e.preventDefault();
                void send();
              }
            }}
          />
          <Button
            size="icon"
            className="shrink-0 rounded-full h-10 w-10"
            onClick={send}
            disabled={sending || !canMessage || (!body.trim() && !file)}
          >
            {sending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <SendHorizontal className="h-4 w-4" />
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
