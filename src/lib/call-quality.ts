/**
 * Connection quality sampling for 1-on-1 WebRTC calls.
 *
 * Reads inbound RTP stats from the peer connection and turns them into a simple
 * level the UI can show: good / fair / poor / lost.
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
        if (typeof s.currentRoundTripTime === "number") rtt = Math.round(s.currentRoundTripTime * 1000);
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
    let level: QualityLevel;
    if (state === "disconnected" || state === "failed") level = "lost";
    else if (kbps < 8 || loss > 10 || rtt > 600) level = "poor";
    else if (kbps < 60 || loss > 3 || rtt > 300) level = "fair";
    else level = "good";

    return { level, kbps, loss: Math.round(loss * 10) / 10, rtt };
  };
}
