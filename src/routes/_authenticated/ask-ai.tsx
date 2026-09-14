import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { TurnstileWidget, type TurnstileHandle } from "@/components/Turnstile";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Bot,
  Loader2,
  Mic,
  Send,
  Square,
  TicketPlus,
  ListChecks,
  Volume2,
  X,
} from "lucide-react";

type Msg = { role: "user" | "assistant"; content: string };

type TicketRow = {
  id: string;
  title: string;
  body: string;
  category: string;
  status: "open" | "awaiting_user" | "resolved";
  is_public: boolean;
  created_at: string;
  updated_at: string;
};

const EDGE_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ask-ai`;
const STT_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/sarvam-stt`;
const TTS_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/sarvam-tts`;

export const Route = createFileRoute("/_authenticated/ask-ai")({
  head: () => ({
    meta: [
      { title: "Ask AI — Pixelabs.in" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AskAiPage,
});

const STATUS_STYLES: Record<string, string> = {
  open: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  awaiting_user: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  resolved: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
};

const STATUS_LABELS: Record<string, string> = {
  open: "Open",
  awaiting_user: "Waiting for you",
  resolved: "Resolved",
};

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

async function blobToWav(blob: Blob): Promise<Blob> {
  const arrayBuf = await blob.arrayBuffer();
  const AC: typeof AudioContext =
    window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const decodeCtx = new AC();
  const decoded = await decodeCtx.decodeAudioData(arrayBuf);
  decodeCtx.close();

  const chCount = decoded.numberOfChannels;
  const mono = new Float32Array(decoded.length);
  for (let ch = 0; ch < chCount; ch++) {
    const data = decoded.getChannelData(ch);
    for (let i = 0; i < data.length; i++) mono[i] += data[i] / chCount;
  }

  const targetRate = 16000;
  const outLen = Math.max(
    1,
    Math.round(mono.length * (targetRate / decoded.sampleRate)),
  );
  const offline = new OfflineAudioContext(1, outLen, targetRate);
  const inBuf = offline.createBuffer(1, mono.length, decoded.sampleRate);
  inBuf.copyToChannel(mono, 0);
  const node = offline.createBufferSource();
  node.buffer = inBuf;
  node.connect(offline.destination);
  node.start();

  const rendered = await offline.startRendering();
  const samples = rendered.getChannelData(0);

  const dataSize = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  const writeU32 = (off: number, v: number) => view.setUint32(off, v, true);
  const writeU16 = (off: number, v: number) => view.setUint16(off, v, true);

  writeStr(0, "RIFF");
  writeU32(4, 36 + dataSize);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  writeU32(16, 16);
  writeU16(20, 1);
  writeU16(22, 1);
  writeU32(24, targetRate);
  writeU32(28, targetRate * 2);
  writeU16(32, 2);
  writeU16(34, 16);
  writeStr(36, "data");
  writeU32(40, dataSize);

  let pos = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(pos, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    pos += 2;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

function audioSourceFromBase64(b64: string): string {
  const raw = b64.trim();
  let s = raw;
  const marker = s.indexOf("base64,");
  if (marker !== -1) s = s.slice(marker + 7);

  const startsWith = (arr: number[]) =>
    arr.every((b, i) => s.charCodeAt(i) === b);

  const bin = atob(s);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

  let type = "audio/mpeg";
  if (startsWith([0x52, 0x49, 0x46, 0x46])) type = "audio/wav";
  else if (startsWith([0x4f, 0x67, 0x67, 0x53])) type = "audio/ogg";
  else if (startsWith([0x49, 0x44, 0x33])) type = "audio/mpeg";

  return URL.createObjectURL(new Blob([bytes], { type }));
}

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
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null);

  // Ticket browser state
  const [showTickets, setShowTickets] = useState(false);
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState(false);
  const [ticketDetailId, setTicketDetailId] = useState<string | null>(null);

  const tsRef = useRef<TurnstileHandle | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const voiceModeRef = useRef(false);
  const objectUrlRef = useRef<string | null>(null);

  const lastUserMsg =
    [...messages].reverse().find((m) => m.role === "user")?.content ?? "";

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, showTicket, showTickets, tickets, ticketDetailId]);

  async function send(overrideText?: string) {
    const text = (overrideText ?? input).trim();
    if (!text || busy) return;
    setInput("");
    setError(null);
    setShowTicket(false);
    setShowTickets(false);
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
      if (voiceModeRef.current) {
        voiceModeRef.current = false;
        void speak(data.answer, next.length);
      }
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

  // ===== Ticket browser: fetch user's tickets =====
  async function loadTickets() {
    if (ticketsLoading) return;
    setShowTickets(true);
    setShowTicket(false);
    setTicketsLoading(true);
    setError(null);
    try {
      const { data, error: qErr } = await supabase
        .from("support_tickets")
        .select("id, title, body, category, status, is_public, created_at, updated_at")
        .order("updated_at", { ascending: false })
        .limit(30);
      if (qErr) throw qErr;
      setTickets((data ?? []) as TicketRow[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load tickets.");
    } finally {
      setTicketsLoading(false);
    }
  }

  // ===== View a ticket: fetch details + replies, then ask AI to summarize =====
  async function viewTicket(ticket: TicketRow) {
    setTicketDetailId(ticket.id);
    setShowTickets(false);
    setBusy(true);
    setError(null);

    // Add a user-visible message indicating ticket selection
    const userMsg: Msg = {
      role: "user",
      content: `Show me ticket: "${ticket.title}"`,
    };

    try {
      // Fetch replies for this ticket
      const { data: replies } = await supabase
        .from("support_ticket_replies")
        .select("body, is_admin, created_at")
        .eq("ticket_id", ticket.id)
        .order("created_at", { ascending: true });

      const replyLines = (replies ?? [])
        .map(
          (r: { body: string; is_admin: boolean; created_at: string }) =>
            `${r.is_admin ? "Team" : "You"} (${formatDate(r.created_at)}): ${r.body}`,
        )
        .join("\n\n");

      const ticketContext = `TICKET DETAILS:
Title: ${ticket.title}
Category: ${ticket.category}
Status: ${STATUS_LABELS[ticket.status] ?? ticket.status}
Created: ${formatDate(ticket.created_at)}
Last updated: ${formatDate(ticket.updated_at)}

DESCRIPTION:
${ticket.body}

${replyLines ? `REPLIES:\n${replyLines}` : "No replies yet."}`;

      const aiPrompt = `Here are the details of a support ticket the user raised on Pixelabs.in. Summarize the issue briefly, then explain the resolution or current status in the language the user is writing in (Hindi/Hinglish if they've been writing in Hindi, English otherwise). Keep it concise and friendly. If the ticket is resolved, clearly state what the resolution was. If it's still open, tell them what's happening.\n\n${ticketContext}`;

      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("Please sign in again.");

      const res = await fetch(EDGE_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          messages: [
            ...messages.slice(-10),
            userMsg,
            { role: "user", content: aiPrompt },
          ].slice(-20),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.answer) {
        throw new Error(
          data?.error ?? "AI could not summarize this ticket. Try again.",
        );
      }
      setMessages([
        ...messages,
        userMsg,
        { role: "assistant", content: data.answer },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load ticket.");
    } finally {
      setBusy(false);
      setTicketDetailId(null);
    }
  }

  // ===== Voice: speak an AI reply (Sarvam Bulbul via sarvam-tts) =====
  async function speak(text: string, idx: number) {
    audioRef.current?.pause();
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    try {
      setSpeakingIdx(idx);
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const res = await fetch(TTS_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ text: text.slice(0, 2000) }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.audio || typeof data.audio !== "string") {
        throw new Error(data?.error || "Could not generate audio for this reply.");
      }
      const src = audioSourceFromBase64(data.audio);
      if (src.startsWith("blob:")) objectUrlRef.current = src;
      const audio = new Audio(src);
      audioRef.current = audio;
      const cleanup = () => {
        setSpeakingIdx(null);
        if (objectUrlRef.current) {
          URL.revokeObjectURL(objectUrlRef.current);
          objectUrlRef.current = null;
        }
      };
      audio.onended = cleanup;
      audio.onerror = cleanup;
      await audio.play();
    } catch (err) {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      setSpeakingIdx(null);
      toast.error(err instanceof Error ? err.message : "Audio playback failed.");
    }
  }

  // ===== Voice: record, transcribe, and send (Sarvam Saaras via sarvam-stt) =====
  async function toggleMic() {
    if (transcribing || busy) return;
    if (recording) {
      recorderRef.current?.stop();
      return;
    }
    if (!("MediaRecorder" in window) || !navigator.mediaDevices?.getUserMedia) {
      toast.error("Voice input is not supported in this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        const type = rec.mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type });
        if (blob.size < 1200) {
          toast.error("Recording was too short. Tap the mic and speak.");
          return;
        }
        void transcribeAndSend(blob);
    };
      rec.start();
      recorderRef.current = rec;
      setRecording(true);
    } catch {
      toast.error("Microphone permission was denied.");
    }
  }

  async function transcribeAndSend(blob: Blob) {
    setTranscribing(true);
    try {
      const wav = await blobToWav(blob);
      const fd = new FormData();
      fd.append("file", wav, "speech.wav");
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const res = await fetch(STT_URL, {
        method: "POST",
          ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
        body: fd,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.transcript) {
        throw new Error(
          data?.error || "Could not transcribe your audio. Please type instead.",
        );
      }
      const text = String(data.transcript).trim();
      if (!text) {
        toast.error("No speech was detected. Please try again.");
        return;
      }
      voiceModeRef.current = true;
      await send(text);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Voice input failed.");
    } finally {
      setTranscribing(false);
    }
  }

  async function submitTicket(e: FormEvent) {
    e.preventDefault();
    if (ticketBusy) return;
    if (!tsToken) {
      toast.error("Please complete the bot verification challenge.");
      return;
    }
    const rawTitle = lastUserMsg || "Question from Ask AI";
    const title =
      rawTitle.length >= 3 ? rawTitle.slice(0, 200) : "Question from Ask AI";
    const transcript = messages
      .map((m) => (m.role === "user" ? "Me" : "AI") + ": " + m.content)
      .join("\n\n");
    const body =
      "Raised from Ask AI:\n\n" +
      transcript.slice(0, 4400) +
      (ticketNote.trim() ? `\n\nAdditional note: ${ticketNote.trim()}` : "");
    setTicketBusy(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData.session?.user?.id;
      if (!userId) throw new Error("Please sign in again.");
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
    <main className="mx-auto flex max-w-2xl flex-col px-4 pb-6">
      <Link to="/" className="text-xs text-muted-foreground hover:text-foreground">
        ← Back to home
      </Link>
      <h1 className="mt-3 flex items-center gap-2 font-display text-3xl font-semibold tracking-tight">
        <Bot className="h-7 w-7" /> Ask AI
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Ask any small question or problem — the AI will try to help. If it can't,
        raise a ticket and the Pixelabs.in team will get back to you. You can
        also tap the mic and speak in Hindi or any Indian language — voice
        replies are spoken aloud.
      </p>

      <div className="mt-6 flex flex-col gap-3">
        {messages.length === 0 && error === null && !showTickets && (
          <div className="rounded-lg border border-dashed border-border bg-muted/40 p-6 text-center text-sm text-muted-foreground">
            No messages yet. Ask your first question below, or tap{" "}
            <strong>My Tickets</strong> to check your support tickets.
          </div>
        )}

        {/* ===== Ticket Browser ===== */}
        {showTickets && (
          <div className="rounded-lg border border-border bg-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-medium">
                <ListChecks className="h-4 w-4" /> Your Tickets
              </div>
              <button
                type="button"
                onClick={() => setShowTickets(false)}
                className="text-muted-foreground hover:text-foreground"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-3 text-xs text-muted-foreground">
              Tap a ticket to see its details and resolution in your language.
            </p>
            {ticketsLoading ? (
              <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading your
                tickets…
              </div>
            ) : tickets.length === 0 ? (
              <div className="py-4 text-center text-sm text-muted-foreground">
                You have no support tickets yet.
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {tickets.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    disabled={busy}
                    onClick={() => void viewTicket(t)}
                    className="flex items-start gap-3 rounded-lg border border-border bg-background p-3 text-left transition-colors hover:bg-accent/50 disabled:opacity-50"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{t.title}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {t.category} · {formatDate(t.created_at)}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[0.65rem] font-medium ${STATUS_STYLES[t.status] ?? "bg-muted text-muted-foreground"}`}
                    >
                      {STATUS_LABELS[t.status] ?? t.status}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ===== Chat Messages ===== */}
        {messages.map((m, i) => (
          <div
            key={i}
            className={
              m.role === "user"
                ? "max-w-[85%] self-end whitespace-pre-wrap rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground"
                : "max-w-[85%] self-start rounded-lg bg-muted px-3 py-2 text-sm"
            }
          >
            {m.role === "user" ? (
              m.content
            ) : (
              <div className="space-y-1.5 [&_a]:text-primary [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-3 [&_code]:rounded [&_code]:bg-background [&_code]:px-1 [&_h1]:text-base [&_h1]:font-semibold [&_h2]:text-base [&_h2]:font-semibold [&_h3]:font-semibold [&_li]:my-0.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-0 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:pl-5">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {m.content}
                </ReactMarkdown>
              </div>
            )}
            {m.role === "assistant" && (
              <button
                type="button"
                onClick={() => void speak(m.content, i)}
                className="mt-1.5 flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
                aria-label="Listen to this reply"
              >
                {speakingIdx === i ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" />
                )}
                {speakingIdx === i ? "Playing…" : "Listen"}
              </button>
            )}
          </div>
        ))}
        {busy && (
          <div className="flex items-center gap-2 self-start rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />{" "}
            {ticketDetailId ? "Loading ticket…" : "Thinking…"}
          </div>
        )}
        {transcribing && (
          <div className="flex items-center gap-2 self-end rounded-lg bg-primary/80 px-3 py-2 text-sm text-primary-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Transcribing your voice…
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </div>
        )}

        {/* ===== Quick Actions ===== */}
        {!showTickets && !showTicket && !busy && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void loadTickets()}
              className="flex items-center gap-1.5 rounded-md border border-input bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
            >
              <ListChecks className="h-4 w-4" /> My Tickets
            </button>
            {canRaiseTicket && (
              <button
                type="button"
                onClick={() => setShowTicket(true)}
                className="flex items-center gap-1.5 rounded-md border border-input bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
              >
                <TicketPlus className="h-4 w-4" /> Raise a ticket
              </button>
            )}
          </div>
        )}
        {showTicket && (
          <form onSubmit={submitTicket} className="space-y-3 rounded-lg border border-border bg-card p-4">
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
            <TurnstileWidget onToken={setTsToken} handleRef={tsRef} className="min-h-[65px]" />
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
          placeholder="Type your question… or tap the mic to speak"
          rows={2}
          maxLength={4000}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <Button
          type="button"
          onClick={() => void toggleMic()}
          disabled={transcribing || busy}
          variant={recording ? "destructive" : "outline"}
          className="h-10 w-10 shrink-0 p-0"
          aria-label={recording ? "Stop recording and send" : "Speak your question"}
        >
          {transcribing ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : recording ? (
            <Square className="h-4 w-4 animate-pulse" />
          ) : (
            <Mic className="h-4 w-4" />
          )}
        </Button>
        <Button
          type="submit"
          disabled={busy || !input.trim()}
          className="h-10 w-10 shrink-0 p-0"
          aria-label="Send"
        >
          <Send className="h-4 w-4" />
        </Button>
      </form>

      {recording && (
        <p className="mt-2 animate-pulse text-center text-xs font-medium text-destructive">
          ● Listening… tap the square to stop and send.
        </p>
      )}
    </main>
  );
}


