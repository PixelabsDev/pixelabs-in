import { useEffect, useRef, useState } from "react";
import {
  Mic,
  MicOff,
  MonitorUp,
  Phone,
  PhoneOff,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  Signal,
  SwitchCamera,
  Video,
  VideoOff,
  WifiOff,
} from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { SasVerification } from "@/lib/call-sas";
import type { CallQuality, QualityLevel } from "@/lib/call-quality";
import type { CallPeer, CallStatus } from "@/components/CallProvider";

interface Props {
  status: CallStatus;
  peer: CallPeer;
  video: boolean;
  muted: boolean;
  camOff: boolean;
  sharing: boolean;
  quality: CallQuality | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  sas?: { emoji: string[]; words: string[]; digits: string } | null;
  sasState: SasVerification;
  peerSas: SasVerification;
  onAccept: () => void;
  onHangup: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onSwitchCamera: () => void;
  onToggleScreenShare: () => void;
}

const QUALITY_LABEL: Record<QualityLevel, string> = {
  good: "Strong connection",
  fair: "Fair connection",
  poor: "Weak connection",
  lost: "Connection lost",
};

const QUALITY_STYLE: Record<QualityLevel, string> = {
  good: "border-emerald-600/40 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400",
  fair: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  poor: "border-destructive/40 bg-destructive/10 text-destructive",
  lost: "border-destructive/60 bg-destructive/15 text-destructive",
};

const LABEL: Record<CallStatus, string> = {
  idle: "",
  outgoing: "Ringing…",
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

/** Elapsed call timer, so "connected" is obvious at a glance. */
function useDuration(active: boolean) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!active) return;
    const start = Date.now();
    const timer = window.setInterval(() => {
      setSeconds(Math.floor((Date.now() - start) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return seconds;
}

function useScreenShareSupported() {
  const [supported, setSupported] = useState(true);
  useEffect(() => {
    setSupported(typeof navigator !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia);
  }, []);
  return supported;
}

export function CallOverlay({
  status,
  peer,
  video,
  muted,
  camOff,
  sharing,
  quality,

  localStream,
  remoteStream,
  sasState,
  peerSas,
  onAccept,
  onHangup,
  onToggleMute,
  onToggleCamera,
  onSwitchCamera,
  onToggleScreenShare,
}: Props) {
  const screenShareSupported = useScreenShareSupported();
  const remoteRef = useStream(remoteStream);
  const localRef = useStream(localStream);
  const duration = useDuration(status === "active");

  const mismatch = sasState === "mismatch" || peerSas === "mismatch";
  const bothVerified = sasState === "verified" && peerSas === "verified";

  return (
    <div className="fixed inset-0 z-[70] flex flex-col items-center justify-between overflow-y-auto bg-background/95 p-6 backdrop-blur">
      <div className="flex flex-col items-center gap-3 pt-10 text-center">
        <Avatar
          profile={{ display_name: peer.name, avatar_url: peer.avatar, username: null }}
          className="h-20 w-20"
        />
        <div>
          <p className="text-lg font-semibold">{peer.name}</p>
          <p className="text-sm text-muted-foreground">
            {status === "active"
              ? `${Math.floor(duration / 60)}:${String(duration % 60).padStart(2, "0")}`
              : LABEL[status]}
          </p>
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

        {(status === "active" || status === "connecting") && quality && (
          <span
            className={cn(
              "flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium",
              QUALITY_STYLE[quality.level],
            )}
            title={`${quality.kbps} kbps · ${quality.loss}% packet loss${quality.rtt ? ` · ${quality.rtt} ms` : ""}`}
          >
            {quality.level === "lost" ? (
              <WifiOff className="h-3.5 w-3.5" />
            ) : (
              <Signal className="h-3.5 w-3.5" />
            )}
            {QUALITY_LABEL[quality.level]}
            <span className="opacity-70">
              · {quality.kbps} kbps{quality.rtt ? ` · ${quality.rtt} ms` : ""}
            </span>
          </span>
        )}

        {quality?.level === "lost" && (
          <p className="max-w-xs text-xs text-destructive">
            Connection lost. Hold on — if it doesn't recover, the call will end.
          </p>
        )}
      </div>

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

      <div className="flex flex-wrap items-center justify-center gap-3 pb-10">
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
              <>
                <Button
                  size="icon"
                  variant="secondary"
                  aria-label={camOff ? "Turn camera on" : "Turn camera off"}
                  onClick={onToggleCamera}
                  className={cn("h-12 w-12 rounded-full", camOff && "bg-muted-foreground/20")}
                >
                  {camOff ? <VideoOff className="h-5 w-5" /> : <Video className="h-5 w-5" />}
                </Button>
                <Button
                  size="icon"
                  variant="secondary"
                  disabled={sharing}
                  aria-label="Switch between front and rear camera"
                  onClick={onSwitchCamera}
                  className="h-12 w-12 rounded-full"
                >
                  <SwitchCamera className="h-5 w-5" />
                </Button>
                {screenShareSupported && (
                  <Button
                    size="icon"
                    variant="secondary"
                    aria-label={sharing ? "Stop screen sharing" : "Share your screen"}
                    onClick={onToggleScreenShare}
                    className={cn(
                      "h-12 w-12 rounded-full",
                      sharing && "bg-primary text-primary-foreground",
                    )}
                  >
                    <MonitorUp className="h-5 w-5" />
                  </Button>
                )}
              </>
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
