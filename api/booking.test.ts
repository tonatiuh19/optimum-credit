import { describe, expect, it } from "vitest";
import { computeBookingSlots, parseBookingHours } from "./index";

// Mon Dec 14 2026, 09:00 LA wall clock (wall-as-UTC ms).
const NOW = Date.UTC(2026, 11, 14, 9, 0);
const rules = { duration_minutes: 30, buffer_minutes: 0, min_notice_hours: 0, max_days_ahead: 7 };
const mon = [{ weekday: 1, start_time: "10:00", end_time: "12:00" }];
const wall = (d: string) => Date.parse(`${d.replace(" ", "T")}Z`);

describe("computeBookingSlots", () => {
  it("cuts weekly hours into call-length slots on the right weekday", () => {
    const days = computeBookingSlots(mon, rules, [], NOW);
    expect(days[0]).toEqual({
      date: "2026-12-14",
      slots: ["2026-12-14 10:00:00", "2026-12-14 10:30:00", "2026-12-14 11:00:00", "2026-12-14 11:30:00"],
    });
    // Next Monday too (7 days ahead), nothing on other days.
    expect(days.map((d) => d.date)).toEqual(["2026-12-14", "2026-12-21"]);
  });

  it("skips booked calls, and the buffer keeps a gap after each call", () => {
    const busy = [{ start: wall("2026-12-14 10:30:00"), end: wall("2026-12-14 11:00:00") }];
    expect(computeBookingSlots(mon, rules, busy, NOW)[0].slots).toEqual([
      "2026-12-14 10:00:00",
      "2026-12-14 11:00:00",
      "2026-12-14 11:30:00",
    ]);
    // 15 min buffer: slots step 45 min and keep 15 min clear around the booked call.
    const withBuffer = computeBookingSlots(mon, { ...rules, buffer_minutes: 15 }, busy, NOW)[0].slots;
    expect(withBuffer).toEqual(["2026-12-14 11:30:00"]);
  });

  it("honors minimum notice and never offers past times", () => {
    const at1015 = Date.UTC(2026, 11, 14, 10, 15);
    expect(computeBookingSlots(mon, { ...rules, min_notice_hours: 1 }, [], at1015)[0].slots).toEqual([
      "2026-12-14 11:30:00",
    ]);
  });

  it("supports split days (lunch break) and drops windows shorter than one call", () => {
    const split = [
      { weekday: 1, start_time: "09:00", end_time: "10:00" },
      { weekday: 1, start_time: "13:00", end_time: "13:20" },
    ];
    expect(computeBookingSlots(split, rules, [], Date.UTC(2026, 11, 14, 8, 0))[0].slots).toEqual([
      "2026-12-14 09:00:00",
      "2026-12-14 09:30:00",
    ]);
  });
});

describe("parseBookingHours", () => {
  it("accepts HH:MM windows and rejects bad input", () => {
    expect(parseBookingHours([{ weekday: 0, start_time: "09:00", end_time: "17:30" }])).toEqual({
      hours: [{ weekday: 0, start_time: "09:00", end_time: "17:30" }],
    });
    expect("error" in parseBookingHours([{ weekday: 7, start_time: "09:00", end_time: "10:00" }])).toBe(true);
    expect("error" in parseBookingHours([{ weekday: 1, start_time: "9am", end_time: "10:00" }])).toBe(true);
    expect("error" in parseBookingHours([{ weekday: 1, start_time: "11:00", end_time: "10:00" }])).toBe(true);
    expect("error" in parseBookingHours("Mon 9-5")).toBe(true);
  });
});
