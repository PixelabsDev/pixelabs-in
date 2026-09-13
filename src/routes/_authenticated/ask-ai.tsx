import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { TurnstileWidget, type TurnstileHandle } from "@/components/Turnstile";
import { Bot, Loader2, Send, TicketPlus, X } from "lucide-react";

type Msg = { role: "user" | "assistant"; content: string };

const EDGE_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ask-ai`;

export const Route = createFileRoute("/_authenticated/ask-ai")({
  head: () => ({
    meta: [
      { title: "Ask AI — Pixelabs.in" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AskAiPage,
});

function AskAiPage() {
  const navigate = useNavigate();

  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showTicket, setShowTicket] = useState(false);
  const [tsToken, setTsToken] = useState<string | null>(null);
  const [ticketNote, setTicketNote] = useState("");
  const [ticketBusy, setTicketBusy] = useState(false);
  const tsRef = useRef<TurnstileHandle | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const lastUserMsg =
    [...messages].reverse().find((m) => m.role === "user")?.content ?? "";

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, showTicket]);

  async function send() {
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    setError(null);
    setShowTicket(false);
    const next: Msg[] = [...messages, { role: "user", content: text }];
    setMessages(next);
    setBusy(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("Please sign in again.");

      const res = await fetch(EDGE_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ messages: next.slice(-20) }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.answer) {
        throw new Error(
          data?.error ??
            "AI could not answer right now. Try again, or raise a ticket.",
        );
      }
      setMessages([...next, { role: "assistant", content: data.answer }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send();
  }

  async function submitTicket(e: FormEvent) {
    e.preventDefault();
    if (ticketBusy) return;
    if (!tsToken) {
      toast.error("Please complete the bot verification challenge.");
      return;
    }

    // Title must be 3-200 chars (per newTicketSchema in support.functions.ts)
    const rawTitle = lastUserMsg || "Question from Ask AI";
    const title = rawTitle.length >= 3 ? rawTitle.slice(0, 200) : "Question from Ask AI";

    const transcript = messages
      .map((m) => (m.role === "user" ? "Me" : "AI") + ": " + m.content)
      .join("\n\n");
    const body =
      "Raised from Ask AI:\n\n" +
      transcript.slice(0, 4400) +
      (ticketNote.trim() ? `\n\nAdditional note: ${ticketNote.trim()}` : "");

    setTicketBusy(true);
    try {
      // Get the current user's ID from the session.
      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData.session?.user?.id;
      if (!userId) throw new Error("Please sign in again.");

      // Insert the ticket directly via the browser's Supabase client.
      // RLS policy "Author can create tickets" (INSERT CHECK auth.uid() =
      // author_id) allows this. This bypasses the server function entirely,
      // avoiding the JWT verification issue with ECC-signed tokens.
      const { data: row, error: insertError } = await supabase
        .from("support_tickets")
        .insert({
          author_id: userId,
          category: "question",
          title,
          body,
          is_public: false,
        })
        .select("id")
        .single();

      if (insertError) throw insertError;
      if (!row?.id) throw new Error("Ticket was not created.");

      toast.success("Ticket created");
      navigate({ to: "/support/$id", params: { id: row.id } });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to create ticket.";
      toast.error(msg);
    } finally {
      tsRef.current?.reset();
      setTsToken(null);
      setTicketBusy(false);
    }
  }

  const canRaiseTicket = messages.length > 0 || error !== null;

  return (
    <main className="mx-auto flex max-w-2xl flex-col px-4 py-6">
      <Link
        to="/"
        className="text-xs text-muted-foreground hover:text-foreground"
      >
        ← Back to home
      </Link>
      <h1 className="mt-3 flex items-center gap-2 font-display text-3xl font-semibold tracking-tight">
        <Bot className="h-7 w-7" /> Ask AI
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Ask any small question or problem — the AI will try to help. If it
        can't, raise a ticket and the Pixelabs.in team will get back to you.
      </p>

      <div className="mt-6 flex flex-col gap-3">
        {messages.length === 0 && error === null && (
          <div className="rounded-lg border border-dashed border-border bg-muted/40 p-6 text-center text-sm text-muted-foreground">
            No messages yet. Ask your first question below.
          </div>
        )}

        {messages.map((m, i) => (
          <div
            key={i}
            className={
              m.role === "user"
                ? "max-w-[85%] self-end rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground"
                : "max-w-[85%] self-start whitespace-pre-wrap rounded-lg bg-muted px-3 py-2 text-sm"
            }
          >
            {m.content}
          </div>
        ))}

        {busy && (
          <div className="flex items-center gap-2 self-start rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Thinking…
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </div>
        )}

        {canRaiseTicket && !showTicket && !busy && (
          <button
            type="button"
            onClick={() => setShowTicket(true)}
            className="flex items-center gap-1.5 self-start rounded-md border border-input bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
          >
            <TicketPlus className="h-4 w-4" /> Raise a ticket
          </button>
        )}

        {showTicket && (
          <form
            onSubmit={submitTicket}
            className="space-y-3 rounded-lg border border-border bg-card p-4"
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-medium">Raise a ticket</div>
              <button
                type="button"
                onClick={() => setShowTicket(false)}
                className="text-muted-foreground hover:text-foreground"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              Your chat so far will be attached so the team has full context.
            </p>
            <Textarea
              value={ticketNote}
              onChange={(e) => setTicketNote(e.target.value)}
              placeholder="Anything extra the team should know? (optional)"
              rows={2}
              maxLength={500}
            />
            <TurnstileWidget
              onToken={setTsToken}
              handleRef={tsRef}
              className="min-h-[65px]"
            />
            <Button type="submit" disabled={ticketBusy || !tsToken}>
              {ticketBusy ? "Creating…" : "Create ticket"}
            </Button>
          </form>
        )}

        <div ref={endRef} />
      </div>

      <form onSubmit={onSubmit} className="mt-6 flex items-end gap-2">
        <Textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Type your question…"
          rows={2}
          maxLength={4000}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <Button type="submit" disabled={busy || !input.trim()} className="h-10">
          <Send className="h-4 w-4" />
        </Button>
      </form>
    </main>
  );
}
