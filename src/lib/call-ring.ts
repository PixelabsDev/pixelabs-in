/**
 * Local ring tones generated with the Web Audio API — no audio files needed.
 *
 * - Ringback: what the CALLER hears while waiting ("ring… ring…").
 * - Incoming ring: what the CALLEE hears while the call screen is up.
 *
 * Both are best-effort: browsers block audio without a user gesture (the
 * caller always has one — they tapped the call button; the callee may not,
 * so the phone buzzes too when vibration is available).
 */

let ctx: AudioContext | null = null;
let timer: number | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC =
      window.AudioContext ??
      (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
    } catch {
      return null;
    }
  }
  if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
  return ctx;
}

/** One soft dual-tone burst with fade edges so it never clicks. */
function burst(freqs: [number, number], seconds: number) {
  const ac = ctx;
  if (!ac) return;
  const start = ac.currentTime;
  for (const f of freqs) {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = "sine";
    osc.frequency.value = f;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.12, start + 0.05);
    gain.gain.setValueAtTime(0.12, start + seconds - 0.05);
    gain.gain.linearRampToValueAtTime(0, start + seconds);
    osc.connect(gain).connect(ac.destination);
    osc.start(start);
    osc.stop(start + seconds);
  }
}

function playTone(onMs: number, offMs: number, freqs: [number, number], vibratePattern?: number[]) {
  stopRing();
  audio();
  burst(freqs, onMs / 1000);
  timer = window.setInterval(() => burst(freqs, onMs / 1000), onMs + offMs);
  if (
    vibratePattern &&
    typeof navigator !== "undefined" &&
    typeof navigator.vibrate === "function"
  ) {
    try {
      navigator.vibrate(vibratePattern);
    } catch {
      /* vibration unsupported — tone only */
    }
  }
}

/** Caller: classic ringback — 1s ring, 2s pause. */
export function startRingback() {
  playTone(1000, 2000, [440, 480]);
}

/** Callee: attention ring — 1.5s ring, 1.5s pause, plus a buzz. */
export function startIncomingRing() {
  playTone(1500, 1500, [540, 660], [500, 400, 500, 2000]);
}

export function stopRing() {
  if (timer !== null) {
    window.clearInterval(timer);
    timer = null;
  }
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate([]); // cancels any repeating vibration pattern
    } catch {
      /* ignore */
    }
  }
}
