/** Group texting helpers shared by the UI (server rules live in api/index.ts). */

/** Twilio group MMS: up to 10 participants, one of them our OFG line. */
export const GROUP_TEXT_MAX_PEOPLE = 9;

/** Splits pasted numbers (commas, semicolons, new lines). */
export function groupPhonesFromText(raw: string): string[] {
  return String(raw || "")
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** US/Canada long code (no toll-free), same rule as the server. */
export function isUsMobileForGroup(raw: string): boolean {
  const d = String(raw || "").replace(/\D/g, "");
  const ten = d.length === 11 && d.startsWith("1") ? d.slice(1) : d;
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(ten) && !/^8(00|33|44|55|66|77|88)/.test(ten);
}

/** +19496740714 → (949) 674-0714 */
export function formatUsPhone(e164: string): string {
  const d = String(e164 || "").replace(/\D/g, "");
  const ten = d.length === 11 && d.startsWith("1") ? d.slice(1) : d;
  return ten.length === 10 ? `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}` : e164;
}

/** US/Canada mobile → E.164 (+1XXXXXXXXXX), or null (same rule as the server). */
export function toGroupE164(raw: string): string | null {
  if (!isUsMobileForGroup(raw)) return null;
  const d = String(raw || "").replace(/\D/g, "");
  return `+1${d.length === 11 ? d.slice(1) : d}`;
}

/** A person picked for a new group text (client, CRM contact or a typed number). */
export type GroupMemberChip = {
  /** E.164 when it's a valid US mobile, else the raw number (flagged invalid). */
  phone: string;
  label: string;
  kind: "client" | "contact" | "phone";
};

/** Adds a chip unless that number is already in the list (compares last 10 digits). */
export function addGroupMemberChip(list: GroupMemberChip[], chip: GroupMemberChip): GroupMemberChip[] {
  const k = (p: string) => p.replace(/\D/g, "").slice(-10);
  return list.some((c) => k(c.phone) === k(chip.phone)) ? list : [...list, chip];
}
