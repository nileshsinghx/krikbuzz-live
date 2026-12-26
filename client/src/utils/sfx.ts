// Zero-asset Web Audio API synthesizer for subtle broadcast chimes
let ctx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
  return ctx;
}

function playTone(
  freq: number,
  duration: number,
  delay = 0,
  type: OscillatorType = 'triangle',
  volume = 0.08
) {
  const c = getCtx();
  if (!c) return;
  const now = c.currentTime + delay;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(c.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playEventSfx(kind: 'four' | 'six' | 'wicket' | 'replay'): void {
  try {
    if (kind === 'four') {
      playTone(523.25, 0.14, 0, 'triangle', 0.07);
      playTone(659.25, 0.22, 0.09, 'triangle', 0.08);
    } else if (kind === 'six') {
      playTone(523.25, 0.12, 0, 'triangle', 0.07);
      playTone(659.25, 0.14, 0.08, 'triangle', 0.08);
      playTone(783.99, 0.28, 0.16, 'triangle', 0.09);
    } else if (kind === 'wicket') {
      playTone(220, 0.18, 0, 'sawtooth', 0.06);
      playTone(155.56, 0.34, 0.14, 'sawtooth', 0.06);
    } else if (kind === 'replay') {
      playTone(440, 0.09, 0, 'sine', 0.05);
      playTone(587.33, 0.12, 0.07, 'sine', 0.05);
    }
  } catch {
    // ignore autoplay restriction errors
  }
}
