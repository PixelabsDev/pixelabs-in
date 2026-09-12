import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { createTicket } from "@/lib/support.functions";
import { supabase } from "@/integrations/supabase/client";
import { installServerFnLogger, getServerFnLog } from "@/lib/serverfn-debug";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { TurnstileWidget, type TurnstileHandle } from "@/components/Turnstile";
import { Bot, Loader2, Send, TicketPlus, X } from "lucide-react";

type Msg = { role: "user" | "assistant"; content: string };

const EDGE_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ask-ai`;

// Record raw /_serverFn HTTP responses so ticket-creation failures can be
// debugged from the on-screen error box (screenshot-friendly).
installServerFnLogger();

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
  const create = useServerFn(createTicket);

  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showTicket, setShowTicket] = useState(false);
  const [tsToken, setTsToken] = useState<string | null>(null);
  const [ticketNote, setTicketNote] = useState("");
  const [ticketBusy, setTicketBusy] = useState(false);
  const [debugBox, setDebugBox] = useState<string | null>(null);
  const tsRef = useRef<TurnstileHandle | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const lastUserMsg =
    [...messages].reverse().find((m) => m.role === "user")?.content ?? "";

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, showTicket, debugBox]);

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
      const row = await create({
        data: {
          category: "question",
          title,
          body,
          isPublic: false,
          turnstileToken: tsToken,
        },
      });
      toast.success("Ticket created");
      setDebugBox(null);
      navigate({ to: "/support/$id", params: { id: row.id } });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to create ticket.";
      toast.error(msg);

      // Build the full debug details for the on-screen error box so any
      // failure (e.g. "Invariant failed") can be diagnosed from a screenshot.
      const hint = /unauthorized/i.test(msg)
        ? "HINT: Yeh login session purana lag raha hai — ek baar Logout karke dobara Login karein, phir try karein.\n\n"
        : "";
      const stack = err instanceof Error ? (err.stack ?? "") : "";
      const fnLog = getServerFnLog();
      const details = [
        "ERROR: " + msg,
        "",
        hint +
          "TIME: " + new Date().toISOString(),
        "PAGE: " + (typeof window !== "undefined" ? window.location.href : ""),
        "USER AGENT: " +
          (typeof navigator !== "undefined" ? navigator.userAgent : ""),
        "",
        "STACK:",
        stack || "<not available>",
        "",
        "SERVER-FUNCTION CALLS (last " + fnLog.length + "):",
        fnLog.length
          ? JSON.stringify(fnLog, null, 2)
          : "<no /_serverFn response captured>",
      ].join("\n");
      setDebugBox(details);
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

        {debugBox && (
          <div className="rounded-lg border-2 border-destructive bg-destructive/10 p-4">
            <div className="mb-2 text-sm font-semibold text-destructive">
              Ticket error details — screenshot me is poora box bhejein:
            </div>
            <pre className="max-h-96 select-text overflow-auto whitespace-pre-wrap break-all rounded bg-background p-3 text-[11px] leading-relaxed">
              {debugBox}
            </pre>
            <button
              type="button"
              onClick={() => setDebugBox(null)}
              className="mt-2 text-xs text-muted-foreground underline hover:text-foreground"
            >
              Close details
            </button>
          </div>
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
