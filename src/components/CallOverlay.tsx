import { useEffect, useRef } from "react";
import { Mic, MicOff, Phone, PhoneOff, ShieldAlert, ShieldCheck, ShieldQuestion, Video, VideoOff } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { SasVerification } from "@/lib/call-sas";
import type { CallPeer, CallStatus } from "@/components/CallProvider";

interface Props {
  status: CallStatus;
  peer: CallPeer;
  video: boolean;
  muted: boolean;
  camOff: boolean;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  sas: { emoji: string[]; words: string[]; digits: string } | null;
  sasState: SasVerification;
  peerSas: SasVerification;
  onConfirmSas: (result: "verified" | "mismatch") => void;
  onAccept: () => void;
  onHangup: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
}

const LABEL: Record<CallStatus, string> = {
  idle: "",
  outgoing: "Calling…",
  incoming: "Incoming call",
  connecting: "Connecting…",
  active: "Connected",
  ended: "Call ended",
};

function useStream(stream: MediaStream | null) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  return ref;
}

export function CallOverlay({
  status,
  peer,
  video,
  muted,
  camOff,
  localStream,
  remoteStream,
  sas,
  sasState,
  peerSas,
  onConfirmSas,
  onAccept,
  onHangup,
  onToggleMute,
  onToggleCamera,
}: Props) {
  const remoteRef = useStream(remoteStream);
  const localRef = useStream(localStream);

  const mismatch = sasState === "mismatch" || peerSas === "mismatch";
  const bothVerified = sasState === "verified" && peerSas === "verified";
  const showSas = (status === "active" || status === "connecting") && sas !== null;

  return (
    <div className="fixed inset-0 z-[70] flex flex-col items-center justify-between overflow-y-auto bg-background/95 p-6 backdrop-blur">
      <div className="flex flex-col items-center gap-3 pt-10 text-center">
        <Avatar
          profile={{ display_name: peer.name, avatar_url: peer.avatar, username: null }}
          className="h-20 w-20"
        />
        <div>
          <p className="text-lg font-semibold">{peer.name}</p>
          <p className="text-sm text-muted-foreground">{LABEL[status]}</p>
        </div>

        {status === "active" && (
          <span
            className={cn(
              "flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium",
              mismatch
                ? "border-destructive/40 bg-destructive/10 text-destructive"
                : bothVerified
                  ? "border-emerald-600/40 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400"
                  : "border-border bg-muted/60 text-muted-foreground",
            )}
          >
            {mismatch ? (
              <>
                <ShieldAlert className="h-3.5 w-3.5" /> Safety code mismatch
              </>
            ) : bothVerified ? (
              <>
                <ShieldCheck className="h-3.5 w-3.5" /> Verified · end-to-end encrypted
              </>
            ) : (
              <>
                <ShieldQuestion className="h-3.5 w-3.5" /> Encrypted · not verified yet
              </>
            )}
          </span>
        )}
      </div>

      {showSas && (
        <div
          className={cn(
            "my-4 w-full max-w-md rounded-2xl border p-4 text-center",
            mismatch ? "border-destructive/50 bg-destructive/5" : "border-border bg-card",
          )}
        >
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Safety number
          </p>
          <p className="mt-2 text-2xl tracking-[0.3em]" aria-label={`Safety emoji ${sas.emoji.join(" ")}`}>
            {sas.emoji.join(" ")}
          </p>
          <p className="mt-1 text-sm font-medium">
            {sas.words.join(" · ")} <span className="text-muted-foreground">({sas.digits})</span>
          </p>

          {mismatch ? (
            <p className="mt-3 text-xs leading-snug text-destructive">
              The codes do not match. End the call — someone may be intercepting it.
            </p>
          ) : sasState === "pending" ? (
            <>
              <p className="mt-3 text-xs leading-snug text-muted-foreground">
                Read this out loud. If {peer.name} sees exactly the same code, the call is secure.
              </p>
              <div className="mt-3 flex justify-center gap-2">
                <Button size="sm" onClick={() => onConfirmSas("verified")}>
                  Codes match
                </Button>
                <Button size="sm" variant="outline" onClick={() => onConfirmSas("mismatch")}>
                  They don&apos;t match
                </Button>
              </div>
            </>
          ) : (
            <p className="mt-3 text-xs leading-snug text-muted-foreground">
              {peerSas === "verified"
                ? "Both of you confirmed this call."
                : `Waiting for ${peer.name} to confirm the code.`}
            </p>
          )}
        </div>
      )}


      {video && (
        <div className="relative my-4 w-full max-w-md overflow-hidden rounded-2xl border border-border bg-muted">
          <video
            ref={remoteRef}
            autoPlay
            playsInline
            className="aspect-[3/4] w-full bg-black object-cover sm:aspect-video"
          />
          <video
            ref={localRef}
            autoPlay
            playsInline
            muted
            className="absolute bottom-3 right-3 h-28 w-20 rounded-xl border border-border object-cover sm:h-32 sm:w-24"
          />
        </div>
      )}
      {!video && remoteStream && <RemoteAudio stream={remoteStream} />}

      <div className="flex items-center gap-4 pb-10">
        {status === "incoming" ? (
          <>
            <Button
              size="icon"
              aria-label="Decline call"
              onClick={onHangup}
              className="h-14 w-14 rounded-full bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              <PhoneOff className="h-5 w-5" />
            </Button>
            <Button
              size="icon"
              aria-label="Accept call"
              onClick={onAccept}
              className="h-14 w-14 rounded-full bg-emerald-600 text-white hover:bg-emerald-700"
            >
              <Phone className="h-5 w-5" />
            </Button>
          </>
        ) : (
          <>
            <Button
              size="icon"
              variant="secondary"
              aria-label={muted ? "Unmute microphone" : "Mute microphone"}
              onClick={onToggleMute}
              className={cn("h-12 w-12 rounded-full", muted && "bg-muted-foreground/20")}
            >
              {muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            </Button>
            {video && (
              <Button
                size="icon"
                variant="secondary"
                aria-label={camOff ? "Turn camera on" : "Turn camera off"}
                onClick={onToggleCamera}
                className={cn("h-12 w-12 rounded-full", camOff && "bg-muted-foreground/20")}
              >
                {camOff ? <VideoOff className="h-5 w-5" /> : <Video className="h-5 w-5" />}
              </Button>
            )}
            <Button
              size="icon"
              aria-label="End call"
              onClick={onHangup}
              className="h-14 w-14 rounded-full bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              <PhoneOff className="h-5 w-5" />
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

function RemoteAudio({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  return <audio ref={ref} autoPlay className="hidden" />;
}
