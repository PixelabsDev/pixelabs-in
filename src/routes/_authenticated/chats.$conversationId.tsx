import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Send } from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { AppShell } from "@/components/shell/AppShell";
import { Avatar } from "@/components/Avatar";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/lib/useAuth";
import {
  getMessages,
  getConversationPartner,
  sendMessage,
  markAsRead,
} from "@/lib/chats";

export const Route = createFileRoute("/_authenticated/chats/$conversationId")({
  head: ({ params }) => ({
    meta: [
      { title: `Chat — Pixelabs.in` },
      { name: "description", content: "Private conversation on Pixelabs.in." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ChatPage,
});

function ChatPage() {
  const { conversationId } = Route.useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const partner = useQuery({
    queryKey: ["chats", "partner", conversationId],
    queryFn: () => getConversationPartner(conversationId),
  });

  const thread = useQuery({
    queryKey: ["chats", "thread", conversationId],
    queryFn: () => getMessages(conversationId),
    refetchInterval: 15000,
  });

  // Mark as read when messages change
  useEffect(() => {
    if (thread.data?.length) {
      markAsRead(conversationId).then(() => {
        queryClient.invalidateQueries({ queryKey: ["chats", "list"] });
      });
    }
  }, [thread.data, conversationId]);

  // Scroll to bottom on new messages
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [thread.data]);

  async function send() {
    if (!body.trim()) return;
    setSending(true);
    try {
      const msg = await sendMessage(conversationId, body);
      if (msg) {
        setBody("");
        if (inputRef.current) inputRef.current.value = "";
        await queryClient.invalidateQueries({
          queryKey: ["chats", "thread", conversationId],
        });
        await queryClient.invalidateQueries({ queryKey: ["chats", "list"] });
      } else {
        toast.error("Could not send message.");
      }
    } catch {
      toast.error("Could not send message.");
    } finally {
      setSending(false);
    }
  }

  const partnerProfile = partner.data;
  const messages = thread.data ?? [];

  return (
    <AppShell>
      <button
        type="button"
        onClick={() => navigate({ to: "/chats" })}
        className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> All chats
      </button>

      {partner.isLoading && (
        <div className="h-16 animate-pulse rounded-2xl border border-border bg-card" />
      )}

      {partnerProfile && (
        <header className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3">
          <Avatar profile={partnerProfile} className="h-10 w-10 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1 truncate text-sm font-semibold">
              {partnerProfile.display_name ?? "Writer"}
              {partnerProfile.verified && <VerifiedBadge />}
            </p>
            {partnerProfile.username && (
              <Link
                to="/u/$username"
                params={{ username: partnerProfile.username }}
                search={{ tab: undefined }}
                className="truncate text-xs text-muted-foreground hover:underline"
              >
                @{partnerProfile.username}
              </Link>
            )}
          </div>
        </header>
      )}

      <div className="mt-4 space-y-2">
        {messages.length === 0 && (
          <p className="rounded-2xl border border-dashed border-border py-12 text-center text-sm text-muted-foreground">
            No messages yet. Say hello.
          </p>
        )}
        {messages.map((m) => {
          const mine = m.sender_id === user?.id;
          return (
            <div
              key={m.id}
              className={`flex ${mine ? "justify-end" : "justify-start"}`}
            >
              <div
                className={
                  mine
                    ? "max-w-[80%] rounded-2xl bg-primary px-3 py-2 text-sm text-primary-foreground"
                    : "max-w-[80%] rounded-2xl border border-border bg-card px-3 py-2 text-sm"
                }
              >
                <p className="whitespace-pre-wrap break-words">{m.content}</p>
                <p
                  className={`mt-1 text-[0.6rem] ${
                    mine ? "text-primary-foreground/70" : "text-muted-foreground"
                  }`}
                >
                  {format(new Date(m.created_at), "d MMM, HH:mm")}
                </p>
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      <div className="sticky bottom-20 mt-4 rounded-2xl border border-border bg-card p-2 lg:bottom-4">
        <div className="flex items-end gap-2">
          <Textarea
            ref={inputRef}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write a message…"
            rows={1}
            className="min-h-[42px] resize-none border-0 bg-transparent focus-visible:ring-0"
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
          />
          <Button
            size="icon"
            onClick={send}
            disabled={sending || !body.trim()}
            className="shrink-0 rounded-xl"
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </AppShell>
  );
}
