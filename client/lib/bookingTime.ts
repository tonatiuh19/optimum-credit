/**
 * Booking times are America/Los_Angeles wall clock strings ("YYYY-MM-DD HH:MM:SS").
 * Parse them as UTC and format in UTC so the visitor's own time zone never shifts them.
 */
function wallToDate(wall: string): Date | null {
  const m = String(wall || "").match(/(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);
  if (!m) return null;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)));
}

const locale = (langEs: boolean) => (langEs ? "es-US" : "en-US");

/** "9:30 AM" */
export function formatBookingTime(wall: string, langEs: boolean): string {
  const d = wallToDate(wall);
  if (!d) return wall;
  return d.toLocaleTimeString(locale(langEs), { timeZone: "UTC", hour: "numeric", minute: "2-digit" });
}

/** "Tue, Dec 16" */
export function formatBookingDay(wall: string, langEs: boolean): string {
  const d = wallToDate(wall);
  if (!d) return wall;
  return d.toLocaleDateString(locale(langEs), { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
}

/** "Tue, Dec 16, 9:30 AM" */
export function formatBookingWhen(wall: string, langEs: boolean): string {
  return `${formatBookingDay(wall, langEs)}, ${formatBookingTime(wall, langEs)}`;
}

/** Short weekday name for 0 = Sunday … 6 = Saturday. */
export function weekdayLabel(weekday: number, langEs: boolean): string {
  // 2026-12-13 was a Sunday.
  const d = new Date(Date.UTC(2026, 11, 13 + weekday));
  return d.toLocaleDateString(locale(langEs), { timeZone: "UTC", weekday: "short" });
}
