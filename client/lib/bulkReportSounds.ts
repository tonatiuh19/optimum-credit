/**
 * Bulk report upload sounds — short synthesized tones (no audio files), quiet by design.
 *  ready     soft "pop"           a draft is ready to review
 *  published bright 2-note chime  a round was published
 *  done      3-note rise          the whole batch is published
 *  attention low soft double tone something needs staff
 * Silent when the Profile notification mute is on or the bulk sound switch is off.
 */
import { isNotificationSoundMuted } from "@/lib/notification-sound";

export type BulkSound = "ready" | "published" | "done" | "attention";

let ctx: AudioContext | null = null;
const lastAt: Partial<Record<BulkSound, number>> = {};
/** Several events at once (e.g. 3 drafts ready together) play one sound. */
const DEBOUNCE_MS = 900;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) ctx = new Ctor();
  if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
  return ctx;
}

function tone(c: AudioContext, freq: number, at: number, dur: number, type: OscillatorType, peak: number, slideTo?: number) {
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, at + dur);
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(peak, at + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(0.06, dur));
  osc.connect(gain);
  gain.connect(c.destination);
  osc.start(at);
  osc.stop(at + dur + 0.03);
}

/** The notes of each sound: [frequency Hz, start offset s, duration s, wave, gain, slide-to Hz?]. */
export const BULK_SOUND_NOTES: Record<BulkSound, Array<[number, number, number, OscillatorType, number, number?]>> = {
  ready: [[660, 0, 0.09, "sine", 0.16, 990]],
  published: [
    [784, 0, 0.16, "triangle", 0.14],
    [1175, 0.09, 0.24, "triangle", 0.12],
  ],
  done: [
    [784, 0, 0.16, "triangle", 0.13],
    [988, 0.11, 0.16, "triangle", 0.13],
    [1319, 0.22, 0.4, "sine", 0.12],
    [1568, 0.24, 0.36, "sine", 0.05],
  ],
  attention: [
    [330, 0, 0.14, "sine", 0.12],
    [262, 0.15, 0.2, "sine", 0.1],
  ],
};

export function bulkSoundAllowed(enabled: boolean): boolean {
  return enabled && !isNotificationSoundMuted();
}

/** Play one bulk sound (no-op when muted, unsupported or just played). Returns whether it played. */
export function playBulkSound(sound: BulkSound, enabled: boolean): boolean {
  if (!bulkSoundAllowed(enabled)) return false;
  const now = Date.now();
  if (now - (lastAt[sound] ?? 0) < DEBOUNCE_MS) return false;
  const c = audio();
  if (!c) return false;
  lastAt[sound] = now;
  const t = c.currentTime + 0.01;
  for (const [f, off, d, w, g, slide] of BULK_SOUND_NOTES[sound]) tone(c, f, t + off, d, w, g, slide);
  return true;
}
