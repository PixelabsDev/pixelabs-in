/**
 * Connection quality sampling for 1-on-1 WebRTC calls.
 *
 * Reads inbound RTP stats from the peer connection and turns them into a
 * simple level the UI can show: good / fair / poor / lost.
 *
 * Tuned to avoid false alarms:
 * - Silence / muted audio drops bitrate to almost nothing — that is not a
 *   network problem, so bitrate is no longer used to judge quality.
 * - A single bad sample (loss burst, brief ICE "disconnected") does not
 *   downgrade the level; it takes consecutive bad samples.
 */

export type QualityLevel = "good" | "fair" | "poor" | "lost";

export interface CallQuality {
  level: QualityLevel;
  /** Incoming media bitrate in kilobits per second. */
  kbps: number;
  /** Packet loss over the last sample, in percent. */
  loss: number;
  /** Round-trip time in milliseconds (0 when unknown). */
  rtt: number;
}

interface Sample {
  bytes: number;
  packets: number;
  lost: number;
  at: number;
}

export function createQualitySampler() {
  let previous: Sample | null = null;
  let poorStreak = 0;
  let lostStreak = 0;

  return async function sample(pc: RTCPeerConnection): Promise<CallQuality> {
    const report = await pc.getStats();
    let bytes = 0;
    let packets = 0;
    let lost = 0;
    let rtt = 0;

    report.forEach((stat) => {
      if (stat.type === "inbound-rtp" && !(stat as { isRemote?: boolean }).isRemote) {
        const s = stat as RTCInboundRtpStreamStats & { packetsLost?: number };
        bytes += s.bytesReceived ?? 0;
        packets += s.packetsReceived ?? 0;
        lost += s.packetsLost ?? 0;
      }
      if (stat.type === "candidate-pair" && (stat as RTCIceCandidatePairStats).nominated) {
        const s = stat as RTCIceCandidatePairStats;
        if (typeof s.currentRoundTripTime === "number")
          rtt = Math.round(s.currentRoundTripTime * 1000);
      }
    });

    const now = Date.now();
    const prev = previous;
    previous = { bytes, packets, lost, at: now };

    if (!prev) return { level: "good", kbps: 0, loss: 0, rtt };

    const seconds = Math.max((now - prev.at) / 1000, 0.001);
    const kbps = Math.max(0, Math.round(((bytes - prev.bytes) * 8) / 1000 / seconds));
    const deltaPackets = Math.max(0, packets - prev.packets);
    const deltaLost = Math.max(0, lost - prev.lost);
    const loss = deltaPackets + deltaLost > 0 ? (deltaLost / (deltaPackets + deltaLost)) * 100 : 0;

    const state = pc.iceConnectionState;
    const dead = state === "failed" || state === "disconnected" || state === "closed";
    // No incoming packets usually means the remote side is muted or silent
    // (DTX), not that the network is bad — never judge quality from that.
    const silent = deltaPackets === 0;

    if (dead) {
      lostStreak += 1;
      // Brief ICE disconnects are routine on mobile radios — only flag the
      // connection as lost after ~6 consecutive seconds.
      return {
        level: lostStreak >= 3 ? "lost" : "fair",
        kbps,
        loss: Math.round(loss * 10) / 10,
        rtt,
      };
    }

    lostStreak = 0;

    const bad = !silent && (loss > 12 || rtt > 700);
    const degraded = !silent && (loss > 4 || rtt > 350);
    if (bad) poorStreak += 1;
    else poorStreak = 0;

    // Require two consecutive bad samples before calling the link "poor".
    const level: QualityLevel = bad && poorStreak >= 2 ? "poor" : degraded ? "fair" : "good";
    return { level, kbps, loss: Math.round(loss * 10) / 10, rtt };
  };
}
