import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { TurnstileWidget, type TurnstileHandle } from "@/components/Turnstile";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Bot, Check, Copy, Loader2, Mic, Send, Square, TicketPlus, Volume2, X } from "lucide-react";

type Msg = { role: "user" | "assistant"; content: string };

const EDGE_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ask-ai`;
const STT_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/groq-stt`;
const TTS_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/groq-tts`;

export const Route = createFileRoute("/_authenticated/ask-ai")({
  head: () => ({
    meta: [{ title: "Ask AI — Pixelabs.in" }, { name: "robots", content: "noindex" }],
  }),
  component: AskAiPage,
});

// Convert any recorded audio blob (webm/opus, mp4, etc.) into 16 kHz mono
// 16-bit PCM WAV — the format the speech-to-text service accepts reliably
// (WebM recordings are rejected by some providers, so we always convert).
async function blobToWav(blob: Blob): Promise<Blob> {
  const arrayBuf = await blob.arrayBuffer();
  const audioWindow = window as Window & { webkitAudioContext?: typeof AudioContext };
  const AC = window.AudioContext ?? audioWindow.webkitAudioContext;
  if (!AC) throw new Error("Audio conversion is not supported in this browser.");
  const decodeCtx = new AC();
  let decoded: AudioBuffer;
  try {
    decoded = await new Promise<AudioBuffer>((resolve, reject) => {
      decodeCtx.decodeAudioData(arrayBuf.slice(0)).then(resolve, reject);
    });
  } finally {
    decodeCtx.close().catch(() => {});
  }

  const chCount = decoded.numberOfChannels;
  const mono = new Float32Array(decoded.length);
  for (let c = 0; c < chCount; c++) {
    const ch = decoded.getChannelData(c);
    for (let i = 0; i < ch.length; i++) mono[i] += ch[i] / chCount;
  }

  const targetRate = 16000;
  const outLen = Math.max(1, Math.ceil((mono.length * targetRate) / decoded.sampleRate));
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
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);
  let off = 44;
  for (let i = 0; i < samples.length; i++, off += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

// Build a playable Blob from the base64 audio the voice service returns.
// Sniff the real container format from magic bytes — the declared MIME
// doesn't always match what the API actually sends. Strips data-URI
// prefixes and whitespace, and handles http(s) URLs as-is.
function audioSourceFromBase64(b64: string): string {
  const raw = b64.trim();
  if (/^https?:\/\//i.test(raw)) return raw;
  let s = raw;
  const marker = s.indexOf("base64,");
  if (marker !== -1) s = s.slice(marker + 7);
  s = s.replace(/\s+/g, "");
  const bin = atob(s);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

  let type = "audio/wav"; // sensible default: WAV container
  const startsWith = (arr: number[]) => arr.every((v, i) => bytes[i] === v);
  if (startsWith([0x52, 0x49, 0x46, 0x46]) /* RIFF */) {
    type = "audio/wav";
  } else if (startsWith([0x49, 0x44, 0x33]) /* ID3 */) {
    type = "audio/mpeg";
  } else if (startsWith([0x4f, 0x67, 0x67, 0x53]) /* OggS */) {
    type = "audio/ogg";
  } else if (startsWith([0x66, 0x4c, 0x61, 0x43]) /* fLaC */) {
    type = "audio/flac";
  } else if (bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0 /* ADTS AAC header */) {
    type = "audio/aac";
  } else if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0 /* MP3 sync */) {
    type = "audio/mpeg";
  }
  return URL.createObjectURL(new Blob([bytes], { type }));
}

// <pre> renderer for AI replies: code block with a Copy button.
function PreWithCopy({ children }: { children?: ReactNode }) {
  const preRef = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    const code =
      preRef.current?.querySelector("code")?.textContent ?? preRef.current?.textContent ?? "";
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error("Could not copy. Please select the code manually.");
    }
  };

  return (
    <div className="relative my-2">
      <button
        type="button"
        onClick={copy}
        className="absolute right-2 top-2 flex items-center gap-1 rounded-md border border-border bg-background/90 px-2 py-1 text-[10px] font-medium text-muted-foreground transition-colors hover:text-foreground"
        aria-label="Copy code"
      >
        {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
        {copied ? "Copied" : "Copy"}
      </button>
      <pre className="max-w-full overflow-x-auto rounded-md bg-muted p-3 text-xs">{children}</pre>
    </div>
  );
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

  const tsRef = useRef<TurnstileHandle | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const voiceModeRef = useRef(false);
  const objectUrlRef = useRef<string | null>(null);
  // A spoken reply can arrive as several audio chunks; each blob URL needs revoking.
  const chunkUrlsRef = useRef<string[]>([]);

  const lastUserMsg = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, showTicket]);

  async function send(overrideText?: string) {
    const text = (overrideText ?? input).trim();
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
          data?.error ?? "AI could not answer right now. Try again, or raise a ticket.",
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

  // ===== Voice: speak an AI reply (Groq Orpheus via groq-tts) =====
  async function speak(text: string, idx: number) {
    audioRef.current?.pause();
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    for (const u of chunkUrlsRef.current) URL.revokeObjectURL(u);
    chunkUrlsRef.current = [];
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
      // groq-tts answers with { audios: string[] }: Orpheus caps a request at
      // roughly 200 characters, so a long reply comes back as several WAV
      // chunks. The older single-audio shape is still accepted, so the two
      // services can be swapped without a flag day.
      const raw: string[] = Array.isArray(data?.audios)
        ? (data.audios as unknown[]).filter((a): a is string => typeof a === "string")
        : typeof data?.audio === "string"
          ? [data.audio as string]
          : [];
      if (!res.ok || raw.length === 0) {
        throw new Error(data?.error || "Could not generate audio for this reply.");
      }
      // Decode and sniff the real audio format, then play via object URLs.
      const srcs = raw.map(audioSourceFromBase64);
      chunkUrlsRef.current = srcs.filter((u) => u.startsWith("blob:"));
      objectUrlRef.current = chunkUrlsRef.current[0] ?? null;
      const cleanup = () => {
        setSpeakingIdx(null);
        for (const u of chunkUrlsRef.current) URL.revokeObjectURL(u);
        chunkUrlsRef.current = [];
        objectUrlRef.current = null;
      };
      // Play the chunks back to back so the reply sounds continuous.
      const playFrom = (i: number) => {
        if (i >= srcs.length) {
          cleanup();
          return;
        }
        const audio = new Audio(srcs[i]);
        audioRef.current = audio;
        audio.onended = () => playFrom(i + 1);
        audio.onerror = cleanup;
        void audio.play().catch(cleanup);
      };
      playFrom(0);
    } catch (err) {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      setSpeakingIdx(null);
      toast.error(err instanceof Error ? err.message : "Audio playback failed.");
    }
  }

  // ===== Voice: record, transcribe, and send (Groq Whisper via groq-stt) =====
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
        throw new Error(data?.error || "Could not transcribe your audio. Please type instead.");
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
        Ask any small question or problem — the AI will try to help. If it can't, raise a ticket and
        the Pixelabs.in team will get back to you. You can also tap the mic and speak in Hindi or
        any Indian language — voice replies are spoken aloud.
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
                ? "max-w-[85%] min-w-0 self-end break-words whitespace-pre-wrap rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground"
                : "max-w-[85%] min-w-0 self-start break-words rounded-lg bg-muted px-3 py-2 text-sm"
            }
          >
            {m.role === "user" ? (
              m.content
            ) : (
              <div className="space-y-1.5 [&_a]:text-primary [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-3 [&_code]:rounded [&_code]:bg-background [&_code]:px-1 [&_h1]:text-base [&_h1]:font-semibold [&_h2]:text-base [&_h2]:font-semibold [&_h3]:font-semibold [&_li]:my-0.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-0 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:pl-5 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_pre_code]:whitespace-pre">
                <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ pre: PreWithCopy }}>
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
            <Loader2 className="h-4 w-4 animate-spin" /> Thinking…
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
