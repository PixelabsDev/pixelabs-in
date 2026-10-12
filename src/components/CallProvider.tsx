import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import {
  loadIceServers,
  purgeOldCallSignals,
  sendSignal,
  subscribeInbox,
  type CallSignal,
} from "@/lib/call-signal";
import { startIncomingRing, startRingback, stopRing } from "@/lib/call-ring";
import { computeSas, type SasVerification } from "@/lib/call-sas";
import { createQualitySampler, type CallQuality } from "@/lib/call-quality";

import { notifyIncomingCall, clearCallNotification } from "@/lib/notify.functions";
import { useAuth } from "@/lib/useAuth";
import { CallOverlay } from "@/components/CallOverlay";

export interface CallPeer {
  id: string;
  name: string;
  avatar: string | null;
}

export type CallStatus = "idle" | "outgoing" | "incoming" | "connecting" | "active" | "ended";

interface CallContextValue {
  status: CallStatus;
  startCall: (peer: CallPeer, video: boolean) => void;
}

const CallContext = createContext<CallContextValue>({ status: "idle", startCall: () => {} });

export function useCall() {
  return useContext(CallContext);
}

export function CallProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const myId = user?.id ?? null;
  const myName =
    (user?.user_metadata?.display_name as string | undefined) ??
    (user?.user_metadata?.username as string | undefined) ??
    "Someone";
  const myAvatar = (user?.user_metadata?.avatar_url as string | undefined) ?? null;

  const [status, setStatus] = useState<CallStatus>("idle");
  const [peer, setPeer] = useState<CallPeer | null>(null);
  const [video, setVideo] = useState(false);
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [sharing, setSharing] = useState(false);

  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [sas, setSas] = useState<{ emoji: string[]; words: string[]; digits: string } | null>(null);
  const [sasState, setSasState] = useState<SasVerification>("pending");
  const [peerSas, setPeerSas] = useState<SasVerification>("pending");
  const [quality, setQuality] = useState<CallQuality | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const callIdRef = useRef<string | null>(null);
  const peerIdRef = useRef<string | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const pendingOfferRef = useRef<RTCSessionDescriptionInit | null>(null);
  const isCallerRef = useRef(false);
  const peerNameRef = useRef<string | null>(null);
  const myCodeRef = useRef<string | null>(null);
  const peerCodeRef = useRef<string | null>(null);
  const facingRef = useRef<"user" | "environment">("user");
  const shareRef = useRef<MediaStream | null>(null);
  // Mirror of `status` readable from the signal handler without re-subscribing.
  const statusRef = useRef<CallStatus>("idle");
  // SDP of the last successfully applied answer (dedupes retransmits).
  const appliedAnswerRef = useRef<string | null>(null);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  /** Dismiss any ringing notification still showing on this device. */
  const closeCallNotifications = useCallback(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.ready
      .then((reg) => reg.getNotifications())
      .then((list) =>
        list.forEach((n) => {
          if (n.tag?.startsWith("call-")) n.close();
        }),
      )
      .catch(() => undefined);
  }, []);

  const cleanup = useCallback(() => {
    closeCallNotifications();
    pcRef.current?.getSenders().forEach((s) => s.track?.stop());
    pcRef.current?.close();
    pcRef.current = null;
    setLocalStream((s) => {
      s?.getTracks().forEach((t) => t.stop());
      return null;
    });
    setRemoteStream(null);
    callIdRef.current = null;
    peerIdRef.current = null;
    pendingIceRef.current = [];
    pendingOfferRef.current = null;
    appliedAnswerRef.current = null;
    isCallerRef.current = false;
    setMuted(false);
    setCamOff(false);
    shareRef.current?.getTracks().forEach((t) => t.stop());
    shareRef.current = null;
    setSharing(false);
    facingRef.current = "user";

    myCodeRef.current = null;
    peerCodeRef.current = null;
    setSas(null);
    setSasState("pending");
    setPeerSas("pending");
    peerNameRef.current = null;
    setPeer(null);
    setStatus("idle");
  }, [closeCallNotifications]);

  const getMedia = useCallback(async (wantVideo: boolean) => {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: wantVideo ? { facingMode: "user" } : false,
    });
    setLocalStream(stream);
    return stream;
  }, []);

  const createPeerConnection = useCallback(
    async (peerId: string, callId: string, stream: MediaStream) => {
      const iceServers = await loadIceServers();
      const pc = new RTCPeerConnection({ iceServers, iceTransportPolicy: "all" });
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      const remote = new MediaStream();
      setRemoteStream(remote);
      pc.ontrack = (event) => {
        event.streams[0]?.getTracks().forEach((t) => remote.addTrack(t));
        setRemoteStream(new MediaStream(remote.getTracks()));
      };
      pc.onicecandidate = (event) => {
        if (event.candidate && myId) {
          void sendSignal(peerId, {
            type: "ice",
            from: myId,
            callId,
            candidate: event.candidate.toJSON(),
          });
        }
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "connected") setStatus("active");
        if (pc.connectionState === "failed") {
          toast.error("Call disconnected.");
          cleanup();
        }
      };
      // Some browsers never report connectionState "connected" — fall back to ICE.
      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed") {
          setStatus("active");
        }
        if (pc.iceConnectionState === "failed") {
          toast.error("Call disconnected.");
          cleanup();
        }
      };

      pcRef.current = pc;
      return pc;
    },
    [cleanup, myId],
  );

  const startCall = useCallback(
    async (target: CallPeer, wantVideo: boolean) => {
      if (!myId) return;
      if (pcRef.current) {
        toast.error("You're already on a call.");
        return;
      }
      const callId = crypto.randomUUID();
      // Housekeeping: drop call signalling rows older than an hour.
      void purgeOldCallSignals();
      callIdRef.current = callId;
      peerIdRef.current = target.id;
      isCallerRef.current = true;
      peerNameRef.current = target.name;
      setPeer(target);
      setVideo(wantVideo);
      setStatus("outgoing");
      try {
        const stream = await getMedia(wantVideo);
        const pc = await createPeerConnection(target.id, callId, stream);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await sendSignal(target.id, {
          type: "invite",
          from: myId,
          callId,
          video: wantVideo,
          name: myName,
          avatar: myAvatar,
        });
        await sendSignal(target.id, { type: "offer", from: myId, callId, sdp: offer });
        // Ring their phone even if the app isn't open.
        void notifyIncomingCall({
          data: { recipientId: target.id, callId, video: wantVideo },
        }).catch(() => undefined);
      } catch {
        toast.error("Could not access your microphone or camera — check browser permissions.");
        cleanup();
      }
    },
    [cleanup, createPeerConnection, getMedia, myAvatar, myId, myName],
  );

  const acceptCall = useCallback(async () => {
    const peerId = peerIdRef.current;
    const callId = callIdRef.current;
    if (!peerId || !callId || !myId) return;
    setStatus("connecting");
    // The offer can land a moment after the invite — wait briefly for it.
    let offer = pendingOfferRef.current;
    for (let i = 0; !offer && i < 50; i += 1) {
      await new Promise((r) => setTimeout(r, 100));
      offer = pendingOfferRef.current;
    }
    if (!offer) {
      // The offer broadcast was lost (e.g. answered from a push notification
      // after the app was closed). Ask the caller to resend it with a fresh
      // ICE session, then wait once more.
      await sendSignal(peerId, { type: "resync", from: myId, callId });
      for (let i = 0; !offer && i < 50; i += 1) {
        await new Promise((r) => setTimeout(r, 100));
        offer = pendingOfferRef.current;
      }
    }
    if (!offer) {
      toast.error("Could not connect to the caller.");
      cleanup();
      return;
    }
    try {
      const stream = await getMedia(video);
      const pc = await createPeerConnection(peerId, callId, stream);
      await pc.setRemoteDescription(offer);
      for (const candidate of pendingIceRef.current) await pc.addIceCandidate(candidate);
      pendingIceRef.current = [];
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await sendSignal(peerId, { type: "answer", from: myId, callId, sdp: answer });
      // The answer is a one-shot broadcast — a single lost packet used to
      // leave the caller stuck on "Calling…" forever. Retransmit a few
      // times; the caller ignores duplicates.
      for (const delay of [1000, 3000, 7000]) {
        window.setTimeout(() => {
          if (pcRef.current === pc && statusRef.current !== "idle") {
            void sendSignal(peerId, { type: "answer", from: myId, callId, sdp: answer });
          }
        }, delay);
      }
    } catch {
      toast.error("Could not access your microphone or camera — check browser permissions.");
      void sendSignal(peerId, { type: "decline", from: myId, callId });
      cleanup();
    }
  }, [cleanup, createPeerConnection, getMedia, myId, video]);

  const hangup = useCallback(() => {
    const peerId = peerIdRef.current;
    const callId = callIdRef.current;
    if (peerId && callId && myId) {
      void sendSignal(peerId, {
        type: status === "incoming" ? "decline" : "hangup",
        from: myId,
        callId,
      });
      if (isCallerRef.current) {
        void clearCallNotification({ data: { recipientId: peerId, callId } }).catch(
          () => undefined,
        );
      }
    }
    cleanup();
  }, [cleanup, myId, status]);

  /** Compare my safety code with the peer's automatically — no manual tapping. */
  const settleSas = useCallback(() => {
    const mine = myCodeRef.current;
    const theirs = peerCodeRef.current;
    if (!mine || !theirs) return;
    const match = mine === theirs;
    setSasState(match ? "verified" : "mismatch");
    setPeerSas(match ? "verified" : "mismatch");
    if (!match) toast.error("Safety codes do not match. This call may be intercepted.");
  }, []);

  // Safety number: derive it as soon as both SDPs exist, on BOTH devices.
  useEffect(() => {
    if (sas) return;
    if (status !== "connecting" && status !== "active") return;
    let cancelled = false;
    let tries = 0;
    const timer = setInterval(() => {
      const pc = pcRef.current;
      tries += 1;
      if (!pc || tries > 40) {
        if (tries > 40) clearInterval(timer);
        return;
      }
      void computeSas(pc.localDescription?.sdp, pc.remoteDescription?.sdp).then((code) => {
        if (!cancelled && code) {
          setSas(code);
          clearInterval(timer);
          const mine = `${code.emoji.join("")}|${code.words.join("-")}|${code.digits}`;
          myCodeRef.current = mine;
          const peerId = peerIdRef.current;
          const callId = callIdRef.current;
          if (peerId && callId && myId) {
            void sendSignal(peerId, { type: "sas-code", from: myId, callId, code: mine });
          }
          settleSas();
        }
      });
    }, 400);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [myId, sas, settleSas, status]);

  // Realtime broadcast is transient, so keep sending the local code until the
  // other device's code arrives. This prevents a dropped first packet from
  // leaving only one side stuck on "not verified yet".
  useEffect(() => {
    if (!sas || sasState !== "pending" || !myId) return;
    const sendCode = () => {
      if (peerCodeRef.current) {
        settleSas();
        return;
      }
      const peerId = peerIdRef.current;
      const callId = callIdRef.current;
      const code = myCodeRef.current;
      if (peerId && callId && code) {
        void sendSignal(peerId, { type: "sas-code", from: myId, callId, code });
      }
    };
    sendCode();
    const timer = window.setInterval(sendCode, 1500);
    return () => window.clearInterval(timer);
  }, [myId, sas, sasState, settleSas]);

  // Connection quality: sample WebRTC stats every 2s while the call is live and
  // warn once when the link degrades badly.
  useEffect(() => {
    if (status !== "connecting" && status !== "active") {
      setQuality(null);
      return;
    }
    const sample = createQualitySampler();
    let warned = false;
    let stopped = false;
    const tick = async () => {
      const pc = pcRef.current;
      if (!pc || stopped) return;
      // Some browsers miss the ICE "connected" event entirely — if the
      // connection is clearly up while we're still "connecting", promote.
      if (status === "connecting") {
        const ice = pc.iceConnectionState;
        if (pc.connectionState === "connected" || ice === "connected" || ice === "completed") {
          setStatus("active");
        }
      }
      try {
        const next = await sample(pc);
        if (stopped) return;
        setQuality(next);
        if (next.level === "poor" || next.level === "lost") {
          if (!warned) {
            warned = true;
            toast.warning(
              next.level === "lost"
                ? "Connection dropped — trying to reconnect…"
                : "Weak connection — audio or video may stutter.",
            );
          }
        } else if (next.level === "good") {
          warned = false;
        }
      } catch {
        /* stats unavailable on this browser */
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 2000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [status]);

  // Safety net: never let a call ring or connect forever. A state stuck on
  // "incoming" after a missed hangup used to auto-decline every later call.
  useEffect(() => {
    if (status !== "incoming" && status !== "outgoing" && status !== "connecting") return;
    const ms = status === "connecting" ? 45_000 : 60_000;
    const timer = window.setTimeout(() => {
      if (statusRef.current !== status) return;
      if (status === "outgoing") {
        const peerId = peerIdRef.current;
        const callId = callIdRef.current;
        if (peerId && callId && myId) {
          void sendSignal(peerId, { type: "hangup", from: myId, callId });
          void clearCallNotification({ data: { recipientId: peerId, callId } }).catch(
            () => undefined,
          );
        }
        toast.error("No answer.");
      } else if (status === "connecting") {
        toast.error("Call could not connect.");
      }
      cleanup();
    }, ms);
    return () => window.clearTimeout(timer);
  }, [cleanup, myId, status]);

  // Audible feedback: ringback tone while outgoing, ring tone while incoming.
  useEffect(() => {
    if (status === "outgoing") startRingback();
    else if (status === "incoming") startIncomingRing();
    return () => stopRing();
  }, [status]);

  // Incoming signalling

  useEffect(() => {
    if (!myId) return;
    const channel = subscribeInbox(myId, (signal: CallSignal) => {
      void (async () => {
        switch (signal.type) {
          case "invite": {
            const busy =
              statusRef.current === "active" ||
              statusRef.current === "connecting" ||
              statusRef.current === "incoming" ||
              statusRef.current === "outgoing";
            if (busy) {
              void sendSignal(signal.from, { type: "decline", from: myId, callId: signal.callId });
              return;
            }
            // Clear any stale state left by a previous call that ended while
            // this device was offline/backgrounded, then ring normally.
            cleanup();
            callIdRef.current = signal.callId;
            peerIdRef.current = signal.from;
            peerNameRef.current = signal.name;
            setPeer({ id: signal.from, name: signal.name, avatar: signal.avatar });
            setVideo(signal.video);
            setStatus("incoming");
            break;
          }
          case "offer": {
            // Fallback: if the invite was missed, ring from the offer itself.
            if (!callIdRef.current && !pcRef.current) {
              callIdRef.current = signal.callId;
              peerIdRef.current = signal.from;
              setPeer({ id: signal.from, name: "Incoming call", avatar: null });
              setVideo(/m=video/.test(signal.sdp.sdp ?? ""));
              setStatus("incoming");
            }
            if (signal.callId !== callIdRef.current) return;
            const existingPc = pcRef.current;
            if (existingPc?.remoteDescription) {
              // Renegotiation (e.g. ICE restart after resync): a newer offer
              // arrived after we already answered — answer this one too.
              try {
                await existingPc.setRemoteDescription(signal.sdp);
                const answer = await existingPc.createAnswer();
                await existingPc.setLocalDescription(answer);
                await sendSignal(signal.from, {
                  type: "answer",
                  from: myId,
                  callId: signal.callId,
                  sdp: answer,
                });
                for (const delay of [1000, 3000, 7000]) {
                  window.setTimeout(() => {
                    if (pcRef.current === existingPc && statusRef.current !== "idle") {
                      void sendSignal(signal.from, {
                        type: "answer",
                        from: myId,
                        callId: signal.callId,
                        sdp: answer,
                      });
                    }
                  }, delay);
                }
              } catch {
                /* stale offer — ignore */
              }
              return;
            }
            pendingOfferRef.current = signal.sdp;
            break;
          }

          case "resync": {
            // Callee accepted but never received our offer — resend it with a
            // fresh ICE session (also regenerates ICE candidates for them).
            if (signal.callId !== callIdRef.current) return;
            const pc = pcRef.current;
            if (!pc || !isCallerRef.current) return;
            try {
              const offer = await pc.createOffer({ iceRestart: true });
              await pc.setLocalDescription(offer);
              await sendSignal(signal.from, {
                type: "offer",
                from: myId,
                callId: signal.callId,
                sdp: offer,
              });
            } catch {
              /* caller connection gone — the callee's accept will time out */
            }
            break;
          }
          case "answer": {
            if (signal.callId !== callIdRef.current || !pcRef.current) return;
            const pc = pcRef.current;
            const sdpKey = JSON.stringify(signal.sdp);
            if (pc.currentRemoteDescription && appliedAnswerRef.current === sdpKey) return; // retransmit duplicate
            try {
              await pc.setRemoteDescription(signal.sdp);
              appliedAnswerRef.current = sdpKey;
              for (const candidate of pendingIceRef.current) await pc.addIceCandidate(candidate);
              pendingIceRef.current = [];
              setStatus("connecting");
            } catch {
              // Stale answer (a newer offer is out) — a fresh one will arrive.
            }
            break;
          }
          case "ice": {
            if (signal.callId !== callIdRef.current) return;
            if (pcRef.current?.remoteDescription)
              await pcRef.current.addIceCandidate(signal.candidate);
            else pendingIceRef.current.push(signal.candidate);
            break;
          }
          case "decline": {
            if (signal.callId !== callIdRef.current) return;
            toast(`${peerNameRef.current ?? "They"} declined the call.`);

            cleanup();
            break;
          }
          case "sas-code": {
            if (signal.callId !== callIdRef.current) return;
            peerCodeRef.current = signal.code;
            const mine = myCodeRef.current;
            const peerId = peerIdRef.current;
            const callId = callIdRef.current;
            if (mine && peerId && callId) {
              void sendSignal(peerId, { type: "sas-code", from: myId, callId, code: mine });
            }
            settleSas();
            break;
          }
          case "sas": {
            if (signal.callId !== callIdRef.current) return;
            setPeerSas(signal.result);
            if (signal.result === "mismatch") {
              toast.error("The other person reported a different safety code.");
            }
            break;
          }
          case "hangup": {
            if (signal.callId !== callIdRef.current) return;
            cleanup();
            break;
          }
          default:
            break;
        }
      })();
    });
    return () => {
      void channel.unsubscribe();
    };
  }, [cleanup, myId, settleSas]);

  // Answer / Reject tapped inside the system notification.
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; action?: string; kind?: string } | null;
      if (!data || data.type !== "notification-action" || data.kind !== "call") return;
      if (data.action === "answer") void acceptCall();
      if (data.action === "decline") hangup();
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [acceptCall, hangup]);

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      localStream?.getAudioTracks().forEach((t) => (t.enabled = m));
      return !m;
    });
  }, [localStream]);

  const toggleCamera = useCallback(() => {
    setCamOff((c) => {
      localStream?.getVideoTracks().forEach((t) => (t.enabled = c));
      return !c;
    });
  }, [localStream]);

  /** Swap the outgoing video track without renegotiating the call. */
  const replaceVideoTrack = useCallback((track: MediaStreamTrack) => {
    const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === "video");
    if (sender) void sender.replaceTrack(track);
  }, []);

  const switchCamera = useCallback(async () => {
    if (!video || sharing) return;
    const next = facingRef.current === "user" ? "environment" : "user";
    try {
      const cam = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: next } },
        audio: false,
      });
      const track = cam.getVideoTracks()[0];
      if (!track) return;
      facingRef.current = next;
      replaceVideoTrack(track);
      setLocalStream((prev) => {
        prev?.getVideoTracks().forEach((t) => t.stop());
        const audio = prev?.getAudioTracks() ?? [];
        return new MediaStream([...audio, track]);
      });
      setCamOff(false);
    } catch {
      toast.error("Could not switch the camera.");
    }
  }, [replaceVideoTrack, sharing, video]);

  const stopScreenShare = useCallback(async () => {
    shareRef.current?.getTracks().forEach((t) => t.stop());
    shareRef.current = null;
    setSharing(false);
    try {
      const cam = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facingRef.current } },
        audio: false,
      });
      const track = cam.getVideoTracks()[0];
      if (!track) return;
      replaceVideoTrack(track);
      setLocalStream((prev) => new MediaStream([...(prev?.getAudioTracks() ?? []), track]));
    } catch {
      /* camera unavailable after sharing — stay audio-only */
    }
  }, [replaceVideoTrack]);

  const toggleScreenShare = useCallback(async () => {
    if (!video) return;
    if (sharing) {
      await stopScreenShare();
      return;
    }
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getDisplayMedia) {
      toast.error(
        "Screen sharing isn't supported on this browser. Mobile Chrome/Safari block it — use a desktop browser.",
      );
      return;
    }
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const track = display.getVideoTracks()[0];
      if (!track) return;
      shareRef.current = display;
      replaceVideoTrack(track);
      setLocalStream((prev) => {
        prev?.getVideoTracks().forEach((t) => t.stop());
        return new MediaStream([...(prev?.getAudioTracks() ?? []), track]);
      });
      setSharing(true);
      setCamOff(false);
      track.addEventListener("ended", () => void stopScreenShare());
    } catch (err) {
      const e = err as DOMException;
      if (e?.name === "NotAllowedError") return; // user cancelled the picker
      toast.error("Screen sharing isn't available on this device.");
    }
  }, [replaceVideoTrack, sharing, stopScreenShare, video]);

  const value = useMemo<CallContextValue>(
    () => ({ status, startCall: (p, v) => void startCall(p, v) }),
    [startCall, status],
  );

  return (
    <CallContext.Provider value={value}>
      {children}
      {status !== "idle" && peer && (
        <CallOverlay
          status={status}
          peer={peer}
          video={video}
          muted={muted}
          camOff={camOff}
          localStream={localStream}
          remoteStream={remoteStream}
          sas={sas}
          sasState={sasState}
          peerSas={peerSas}
          onAccept={() => void acceptCall()}
          onHangup={hangup}
          onToggleMute={toggleMute}
          onToggleCamera={toggleCamera}
          sharing={sharing}
          quality={quality}

          onSwitchCamera={() => void switchCamera()}
          onToggleScreenShare={() => void toggleScreenShare()}
        />
      )}
    </CallContext.Provider>
  );
}
