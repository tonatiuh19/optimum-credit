/** Formats an event session wall-clock DATETIME (America/Los_Angeles) as stored, e.g. "Sat, Dec 20, 9:00 AM". */
export function formatSessionWhen(startsAt: string, langEs: boolean): string {
  const raw = String(startsAt || "").trim();
  if (!raw) return "";
  // Wall-clock DATETIME from API (America/Los_Angeles) — display as stored.
  const normalized = raw.replace("T", " ").slice(0, 16);
  try {
    const d = new Date(raw.includes("T") ? raw : raw.replace(" ", "T"));
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleString(langEs ? "es-US" : "en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
    }
  } catch {
    /* fall through */
  }
  return normalized;
}
