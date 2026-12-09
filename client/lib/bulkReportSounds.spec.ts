// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const started: number[] = [];
class FakeCtx {
  state = "running";
  currentTime = 0;
  destination = {};
  resume = async () => undefined;
  createOscillator() {
    return { type: "", frequency: { setValueAtTime: (f: number) => started.push(f), exponentialRampToValueAtTime: () => undefined }, connect: () => undefined, start: () => undefined, stop: () => undefined };
  }
  createGain() {
    return { gain: { setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined }, connect: () => undefined };
  }
}
let muted = false;
vi.mock("@/lib/notification-sound", () => ({ isNotificationSoundMuted: () => muted }));

describe("bulk report sounds", () => {
  beforeEach(() => {
    (window as unknown as { AudioContext: unknown }).AudioContext = FakeCtx;
    started.length = 0;
    muted = false;
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it("plays the notes of each sound once; repeated events within a moment play once", async () => {
    const { playBulkSound, BULK_SOUND_NOTES } = await import("./bulkReportSounds");
    expect(playBulkSound("done", true)).toBe(true);
    expect(started).toHaveLength(BULK_SOUND_NOTES.done.length);
    expect(playBulkSound("done", true)).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(playBulkSound("done", true)).toBe(true);
  });

  it("silent when the bulk switch is off or the Profile notification mute is on", async () => {
    const { playBulkSound } = await import("./bulkReportSounds");
    vi.advanceTimersByTime(5000);
    expect(playBulkSound("published", false)).toBe(false);
    muted = true;
    expect(playBulkSound("published", true)).toBe(false);
    expect(started).toHaveLength(0);
  });

  it("every sound is short and quiet", async () => {
    const { BULK_SOUND_NOTES } = await import("./bulkReportSounds");
    for (const notes of Object.values(BULK_SOUND_NOTES)) {
      for (const [, off, dur, , gain] of notes) {
        expect(off + dur).toBeLessThanOrEqual(0.7);
        expect(gain).toBeLessThanOrEqual(0.2);
      }
    }
  });
});
