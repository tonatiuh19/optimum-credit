/**
 * Group texting end to end (Dec 20, 2026) against a fake Twilio adapter:
 * groups started on someone's phone, webhook retries, 1:1 autocreations released,
 * other Twilio services ignored, STOP in a group, phone-side member changes linked,
 * staff create/send checks, the 1:1 duplicate guard and the ATLAS tools.
 * Uses a temporary test line owned by César; everything is cleaned up after.
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import type { Pool, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import {
  __setGroupTwilioForTests,
  createServer,
  createSession,
  executeAdminAiTool,
  type GroupTwilioAdapter,
  type GroupTwilioParticipant,
} from "./index";
import { createIntegrationTestPool } from "./testDbCleanup";

const CESAR = 90001;
const SERVICE = "ISvitestgroup";
const R = String(Date.now()).slice(-4);
const LINE = `+1949555${R}`;
const A = `+1310555${R}`;
const B = `+1213555${R}`;
const C = `+1714555${R}`;
const D = `+1626555${R}`;
const CH = (n: number) => `CHvitest${R}${n}`;
const OK = { confirm: true, confirm_phrase: "CONFIRM" };

type FakeConv = { participants: GroupTwilioParticipant[]; messages: Array<{ sid: string; author: string; body: string }> };
const convs = new Map<string, FakeConv>();
const calls: string[] = [];
let seq = 0;
let failNextFetch = false;
/** Runs inside createGroup, like Twilio firing its webhook before the API call returns. */
let duringCreate: ((sid: string) => Promise<void>) | null = null;
const ext = (phone: string): GroupTwilioParticipant => ({ sid: `MB${++seq}`, identity: null, address: phone, proxyAddress: null, projectedAddress: null });
const ours = (): GroupTwilioParticipant => ({ sid: `MB${++seq}`, identity: null, address: null, proxyAddress: null, projectedAddress: LINE });

const fake: GroupTwilioAdapter = {
  ensureService: async () => SERVICE,
  findMessagingServiceForNumber: async () => "MGvitest",
  numberInAccount: async () => ({ mms: true }),
  enableAddress: async () => "IGvitest",
  disableAddress: async () => undefined,
  async createGroup(_s, o) {
    const sid = CH(900 + ++seq);
    convs.set(sid, { participants: [...o.phones.map(ext), ours()], messages: [] });
    calls.push(`create:${o.phones.length}`);
    if (duringCreate) await duringCreate(sid);
    return sid;
  },
  async fetchConversation(_s, sid) {
    if (failNextFetch) {
      failNextFetch = false;
      throw new Error("twilio 503");
    }
    return convs.has(sid) ? { sid, chatServiceSid: SERVICE, friendlyName: null, state: "active", messagingServiceSid: "MGvitest" } : null;
  },
  listParticipants: async (_s, sid) => convs.get(sid)?.participants ?? [],
  listMessages: async () => [],
  listRecentConversations: async () => [],
  async addParticipant(_s, sid, phone) {
    const p = ext(phone);
    convs.get(sid)!.participants.push(p);
    return p.sid;
  },
  async removeParticipant(_s, sid, psid) {
    const c = convs.get(sid)!;
    c.participants = c.participants.filter((p) => p.sid !== psid);
    calls.push(`remove:${psid}`);
  },
  async sendMessage(_s, sid, o) {
    const m = { sid: `IMvitest${R}${++seq}`, author: o.author, body: o.body };
    convs.get(sid)!.messages.push(m);
    calls.push(`send:${o.body}`);
    return m.sid;
  },
  uploadMedia: async () => "MEvitest",
  mediaTempUrl: async () => null,
  async deleteConversation(_s, sid) {
    convs.delete(sid);
    calls.push(`delete:${sid}`);
  },
  setMessagingService: async () => undefined,
};

let pool: Pool;
let app: ReturnType<typeof createServer>;
let token = "";
let lineId = 0;

const hook = (b: Record<string, string>) =>
  request(app).post("/api/webhooks/twilio/conversations").type("form").send({ ChatServiceSid: SERVICE, ...b });
const groupById = async (id: number) =>
  ((await pool.query<RowDataPacket[]>(`SELECT * FROM conversations WHERE id = ?`, [id]))[0][0] as RowDataPacket);
const groupBySid = async (sid: string) =>
  ((await pool.query<RowDataPacket[]>(`SELECT * FROM conversations WHERE twilio_conversation_sid = ?`, [sid]))[0][0] as RowDataPacket | undefined);

beforeAll(async () => {
  pool = createIntegrationTestPool();
  app = createServer();
  __setGroupTwilioForTests(fake, SERVICE);
  const [ins] = await pool.query<ResultSetHeader>(
    `INSERT INTO admin_phone_numbers (e164, friendly_name, twilio_sid, assigned_admin_id, capabilities_json, is_active, group_texting_enabled)
     VALUES (?, 'vitest group line', 'PNvitest', ?, '{"sms":true,"mms":true}', 1, 1)`,
    [LINE, CESAR],
  );
  lineId = ins.insertId;
  const [[a]] = await pool.query<RowDataPacket[]>(`SELECT email FROM admins WHERE id = ?`, [CESAR]);
  token = await createSession("admin", CESAR, String(a.email), "127.0.0.1", `vitest-group-${R}`);
}, 60_000);

afterAll(async () => {
  __setGroupTwilioForTests(null);
  const [cv] = await pool.query<RowDataPacket[]>(`SELECT id FROM conversations WHERE ofg_number_id = ?`, [lineId]);
  const ids = cv.map((r) => Number(r.id));
  if (ids.length) {
    await pool.query(`DELETE FROM audit_logs WHERE entity_type = 'conversation' AND entity_id IN (?)`, [ids]);
    await pool.query(`DELETE FROM conversations WHERE id IN (?)`, [ids]);
  }
  await pool.query(`DELETE FROM twilio_conversation_events WHERE conversation_sid LIKE ?`, [`CHvitest${R}%`]);
  await pool.query(`DELETE FROM admin_notifications WHERE admin_id = ? AND JSON_UNQUOTE(JSON_EXTRACT(payload_json, '$.provider_message_id')) LIKE ?`, [CESAR, `IMvitest${R}%`]);
  const last10 = [A, B, C, D].map((p) => p.slice(-10));
  await pool.query(`DELETE FROM sms_opt_outs WHERE phone_last10 IN (?)`, [last10]);
  await pool.query(`DELETE FROM conversation_unknown_contacts WHERE phone_e164 IN (?)`, [[A, B, C, D]]);
  await pool.query(`DELETE FROM admin_sessions WHERE admin_id = ? AND user_agent = ?`, [CESAR, `vitest-group-${R}`]);
  await pool.query(`DELETE FROM admin_phone_numbers WHERE id = ?`, [lineId]);
  await pool.end();
}, 60_000);

describe("group texting", () => {
  it("a group started on someone's phone shows up, once, with its members and message", async () => {
    convs.set(CH(1), { participants: [ext(A), ext(B), ours()], messages: [] });
    expect((await hook({ EventType: "onConversationAdded", ConversationSid: CH(1) })).status).toBe(200);
    const msg = { EventType: "onMessageAdded", ConversationSid: CH(1), MessageSid: `IMvitest${R}1`, Author: A, Body: "hi team" };
    expect((await hook(msg)).status).toBe(200);
    expect((await hook({ ...msg, RetryCount: "1" })).status).toBe(200); // Twilio retry → no duplicate
    const g = await groupBySid(CH(1));
    expect(g).toBeTruthy();
    expect(Number(g!.is_group)).toBe(1);
    expect(g!.group_origin).toBe("phone");
    expect(Number(g!.ofg_number_id)).toBe(lineId);
    expect(Number(g!.assigned_admin_id)).toBe(CESAR);
    expect(g!.client_id).toBeNull();
    const [m] = await pool.query<RowDataPacket[]>(`SELECT * FROM conversation_messages WHERE conversation_id = ? AND direction = 'inbound'`, [g!.id]);
    expect(m).toHaveLength(1);
    expect(m[0].from_address).toBe(A);
    const [mem] = await pool.query<RowDataPacket[]>(`SELECT phone_e164 FROM conversation_group_members WHERE conversation_id = ? AND removed_at IS NULL`, [g!.id]);
    expect(mem.map((r) => r.phone_e164).sort()).toEqual([A, B].sort());
  });

  it("a 1:1 Twilio autocreated is released (1:1 stays on the SMS webhook); other services are ignored", async () => {
    convs.set(CH(2), { participants: [ext(C), ours()], messages: [] });
    await hook({ EventType: "onConversationAdded", ConversationSid: CH(2) });
    // Early events may arrive before every member is attached → never delete on those.
    expect(calls).not.toContain(`delete:${CH(2)}`);
    await hook({ EventType: "onMessageAdded", ConversationSid: CH(2), MessageSid: `IMvitest${R}20`, Author: C, Body: "hello 1:1" });
    expect(await groupBySid(CH(2))).toBeUndefined();
    expect(calls).toContain(`delete:${CH(2)}`);
    // Safety net: Twilio never called the SMS webhook → the 1:1 text is replayed into the 1:1 inbox.
    const [stored] = await pool.query<RowDataPacket[]>(
      `SELECT cv.is_group, cv.ofg_number_id, m.from_address FROM conversation_messages m JOIN conversations cv ON cv.id = m.conversation_id WHERE m.provider_message_id = ?`,
      [`IMvitest${R}20`],
    );
    expect(stored).toHaveLength(1);
    expect(Number(stored[0].is_group)).toBe(0);
    expect(Number(stored[0].ofg_number_id)).toBe(lineId);
    // Twilio then also delivers it to the SMS webhook → not shown twice.
    await request(app).post("/api/webhooks/twilio/sms").type("form").send({ From: C, To: LINE, Body: "hello 1:1", MessageSid: `SMvitest${R}20` });
    const [dup] = await pool.query<RowDataPacket[]>(`SELECT id FROM conversation_messages WHERE provider_message_id = ?`, [`SMvitest${R}20`]);
    expect(dup).toHaveLength(0);
    convs.set(CH(3), { participants: [ext(C), ext(D), ours()], messages: [] });
    await hook({ EventType: "onConversationAdded", ConversationSid: CH(3), ChatServiceSid: "ISsomeoneelse" });
    expect(await groupBySid(CH(3))).toBeUndefined();
  });

  it("a 1:1 the SMS webhook already stored is not replayed again", async () => {
    await request(app).post("/api/webhooks/twilio/sms").type("form").send({ From: D, To: LINE, Body: "webhook first", MessageSid: `SMvitest${R}21` });
    convs.set(CH(4), { participants: [ext(D), ours()], messages: [] });
    await hook({ EventType: "onMessageAdded", ConversationSid: CH(4), MessageSid: `IMvitest${R}21`, Author: D, Body: "webhook first" });
    expect(calls).toContain(`delete:${CH(4)}`);
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT provider_message_id FROM conversation_messages WHERE provider_message_id IN (?)`,
      [[`SMvitest${R}21`, `IMvitest${R}21`]],
    );
    expect(rows.map((r) => r.provider_message_id)).toEqual([`SMvitest${R}21`]);
  });

  it("the same text arriving on the 1:1 webhook is not shown twice", async () => {
    const res = await request(app).post("/api/webhooks/twilio/sms").type("form")
      .send({ From: A, To: LINE, Body: "hi team", MessageSid: `SMvitest${R}1` });
    expect(res.status).toBe(200);
    const [rows] = await pool.query<RowDataPacket[]>(`SELECT id FROM conversation_messages WHERE provider_message_id = ?`, [`SMvitest${R}1`]);
    expect(rows).toHaveLength(0);
  });

  it("phone-side member change → new thread linked to the old one", async () => {
    convs.set(CH(4), { participants: [ext(A), ext(B), ext(C), ours()], messages: [] });
    await hook({ EventType: "onConversationAdded", ConversationSid: CH(4) });
    const g1 = await groupBySid(CH(1));
    const g4 = await groupBySid(CH(4));
    expect(Number(g4!.group_parent_conversation_id)).toBe(Number(g1!.id));
  });

  it("STOP in a group: opted out everywhere and removed from the group", async () => {
    await hook({ EventType: "onMessageAdded", ConversationSid: CH(4), MessageSid: `IMvitest${R}2`, Author: C, Body: "STOP" });
    const g4 = await groupBySid(CH(4));
    const [[m]] = await pool.query<RowDataPacket[]>(`SELECT removed_at, removed_reason FROM conversation_group_members WHERE conversation_id = ? AND phone_e164 = ?`, [g4!.id, C]);
    expect(m.removed_reason).toBe("opt_out");
    expect(calls.some((c) => c.startsWith("remove:"))).toBe(true);
    const [opt] = await pool.query<RowDataPacket[]>(`SELECT id FROM sms_opt_outs WHERE phone_last10 = ?`, [C.slice(-10)]);
    expect(opt.length).toBeGreaterThan(0);
  });

  it("staff create: needs 'they know each other', blocks opted-out numbers, sends the first text", async () => {
    const base = { ofg_number_id: lineId, phones: [A, D], body: "Welcome both!", name: "vitest group" };
    const auth = { Authorization: `Bearer ${token}` };
    expect((await request(app).post("/api/admin/group-texts").set(auth).send({ ...base, members_know_each_other: false })).status).toBe(400);
    const blocked = await request(app).post("/api/admin/group-texts").set(auth).send({ ...base, phones: [A, C], members_know_each_other: true });
    expect(blocked.status).toBe(400);
    expect(blocked.body.error).toMatch(/STOP/);
    const ok = await request(app).post("/api/admin/group-texts").set(auth).send({ ...base, members_know_each_other: true });
    expect(ok.status).toBe(201);
    expect(ok.body.group.members).toHaveLength(2);
    expect(ok.body.messages.at(-1).body).toBe("Welcome both!");
    expect(calls).toContain("send:Welcome both!");

    const list = await request(app).get("/api/admin/group-texts").set(auth);
    expect(list.status).toBe(200);
    expect(list.body.groups.some((g: any) => g.id === ok.body.group.id)).toBe(true);
    expect(list.body.lines.some((l: any) => l.id === lineId)).toBe(true);
  });

  it("a group whose members arrive after the first event is not lost", async () => {
    convs.set(CH(5), { participants: [ours()], messages: [] });
    await hook({ EventType: "onConversationAdded", ConversationSid: CH(5) });
    expect(calls).not.toContain(`delete:${CH(5)}`);
    convs.get(CH(5))!.participants.push(ext(A), ext(D));
    await hook({ EventType: "onMessageAdded", ConversationSid: CH(5), MessageSid: `IMvitest${R}50`, Author: D, Body: "late members" });
    const g = await groupBySid(CH(5));
    expect(g).toBeTruthy();
  });

  it("a failed webhook is re-processed on Twilio's retry; a processed one is not", async () => {
    convs.set(CH(6), { participants: [ext(A), ext(D), ours()], messages: [] });
    const ev = { EventType: "onMessageAdded", ConversationSid: CH(6), MessageSid: `IMvitest${R}60`, Author: A, Body: "retry me" };
    failNextFetch = true;
    expect((await hook(ev)).status).toBe(500);
    expect(await groupBySid(CH(6))).toBeUndefined();
    expect((await hook({ ...ev, RetryCount: "1" })).status).toBe(200);
    const g = await groupBySid(CH(6));
    const [m] = await pool.query<RowDataPacket[]>(`SELECT id FROM conversation_messages WHERE conversation_id = ? AND provider_message_id = ?`, [g!.id, ev.MessageSid]);
    expect(m).toHaveLength(1);
    const [[e]] = await pool.query<RowDataPacket[]>(`SELECT status FROM twilio_conversation_events WHERE message_sid = ?`, [ev.MessageSid]);
    expect(e.status).toBe("processed");
  });

  it("our own sent text echoed by the webhook is not stored twice", async () => {
    const g = await groupBySid(CH(6));
    const auth = { Authorization: `Bearer ${token}` };
    const r = await request(app).post(`/api/admin/group-texts/${g!.id}/messages`).set(auth).send({ body: "from staff" });
    expect(r.status).toBe(200);
    await hook({ EventType: "onMessageAdded", ConversationSid: CH(6), MessageSid: r.body.message_sid, Author: LINE, Body: "from staff" });
    const [m] = await pool.query<RowDataPacket[]>(`SELECT id, direction, sent_by_admin_id FROM conversation_messages WHERE provider_message_id = ?`, [r.body.message_sid]);
    expect(m).toHaveLength(1);
    expect(m[0].direction).toBe("outbound");
    expect(Number(m[0].sent_by_admin_id)).toBe(CESAR);
  });

  it("staff create survives Twilio's webhook creating the row first", async () => {
    duringCreate = async (sid) => {
      await hook({ EventType: "onConversationAdded", ConversationSid: sid });
    };
    try {
      const r = await request(app).post("/api/admin/group-texts").set({ Authorization: `Bearer ${token}` })
        .send({ ofg_number_id: lineId, phones: [A, B], body: "race", name: "vitest race", members_know_each_other: true });
      expect(r.status).toBe(201);
      expect(r.body.group.origin).toBe("staff");
      expect(r.body.group.parent_conversation_id).toBeNull();
      const [rows] = await pool.query<RowDataPacket[]>(`SELECT id FROM conversations WHERE group_name = 'vitest race' AND ofg_number_id = ?`, [lineId]);
      expect(rows).toHaveLength(1);
      expect(r.body.messages.filter((m: any) => m.direction === "system")).toHaveLength(0);
    } finally {
      duringCreate = null;
    }
  });

  it("START after STOP lifts the opt-out", async () => {
    await hook({ EventType: "onMessageAdded", ConversationSid: CH(4), MessageSid: `IMvitest${R}3`, Author: C, Body: "START" });
    const [opt] = await pool.query<RowDataPacket[]>(`SELECT id FROM sms_opt_outs WHERE phone_last10 = ?`, [C.slice(-10)]);
    expect(opt).toHaveLength(0);
  });

  it("rejects bad members: 1 person, 10 people, toll-free, international, our own line", async () => {
    const auth = { Authorization: `Bearer ${token}` };
    const base = { ofg_number_id: lineId, body: "x", members_know_each_other: true };
    const post = (phones: string[]) => request(app).post("/api/admin/group-texts").set(auth).send({ ...base, phones });
    expect((await post([A])).status).toBe(400);
    const ten = Array.from({ length: 10 }, (_, i) => `+1310556${String(1000 + i)}`);
    expect((await post(ten)).body.error).toMatch(/Max 9/);
    expect((await post([A, "+18005551212"])).status).toBe(400);
    expect((await post([A, "+525512345678"])).status).toBe(400);
    expect((await post([A, LINE])).body.error).toMatch(/OFG lines/);
    expect((await post([A, A, `(${A.slice(2, 5)}) ${A.slice(5, 8)}-${A.slice(8)}`])).status).toBe(400); // dedupes to 1
  });

  it("members: add, refuse duplicates, remove (Twilio + local)", async () => {
    const auth = { Authorization: `Bearer ${token}` };
    const g = await groupBySid(CH(6));
    const add = await request(app).post(`/api/admin/group-texts/${g!.id}/members`).set(auth).send({ phone: B });
    expect(add.status).toBe(200);
    expect(add.body.group.members.filter((m: any) => !m.removed)).toHaveLength(3);
    expect((await request(app).post(`/api/admin/group-texts/${g!.id}/members`).set(auth).send({ phone: B })).status).toBe(400);
    const mem = add.body.group.members.find((m: any) => m.phone_e164 === B);
    const del = await request(app).delete(`/api/admin/group-texts/${g!.id}/members/${mem.id}`).set(auth);
    expect(del.status).toBe(200);
    expect(del.body.group.members.find((m: any) => m.phone_e164 === B).removed_reason).toBe("staff");
    expect(calls.filter((c) => c.startsWith("remove:")).length).toBeGreaterThanOrEqual(2);
  });

  it("close, rename, and a group deleted in Twilio closes here", async () => {
    const auth = { Authorization: `Bearer ${token}` };
    const g = await groupBySid(CH(5));
    const r = await request(app).patch(`/api/admin/group-texts/${g!.id}`).set(auth).send({ status: "closed", name: "Renamed" });
    expect(r.body.group.status).toBe("closed");
    expect(r.body.group.name).toBe("Renamed");
    expect((await request(app).patch(`/api/admin/group-texts/${g!.id}`).set(auth).send({ status: "weird" })).status).toBe(400);
    await hook({ EventType: "onConversationRemoved", ConversationSid: CH(1) });
    expect((await groupBySid(CH(1)))!.status).toBe("closed");
  });

  it("permissions: other staff can't see César's group or use his line; non-super can't toggle lines", async () => {
    const [[lecca]] = await pool.query<RowDataPacket[]>(`SELECT id, email FROM admins WHERE id = 150002`);
    const t2 = await createSession("admin", Number(lecca.id), String(lecca.email), "127.0.0.1", `vitest-group-${R}`);
    const auth = { Authorization: `Bearer ${t2}` };
    const g = await groupBySid(CH(6));
    expect((await request(app).get(`/api/admin/group-texts/${g!.id}`).set(auth)).status).toBe(404);
    const list = await request(app).get("/api/admin/group-texts").set(auth);
    expect(list.body.groups.some((x: any) => x.id === Number(g!.id))).toBe(false);
    const create = await request(app).post("/api/admin/group-texts").set(auth)
      .send({ ofg_number_id: lineId, phones: [A, D], body: "x", members_know_each_other: true });
    expect(create.status).toBe(403);
    // A plain agent (no OFG line, not super admin): no group texts at all, can't touch lines.
    const email = `vitest-group-${R}@example.test`;
    const [ins] = await pool.query<ResultSetHeader>(
      `INSERT INTO admins (email, first_name, last_name, role, status, preferred_language) VALUES (?, 'Group', 'Agent', 'agent', 'active', 'en')`,
      [email],
    );
    try {
      const t3 = await createSession("admin", ins.insertId, email, "127.0.0.1", `vitest-group-${R}`);
      const a3 = { Authorization: `Bearer ${t3}` };
      expect((await request(app).patch(`/api/admin/group-texts/lines/${lineId}`).set(a3).send({ enabled: false })).status).toBe(403);
      expect((await request(app).get("/api/admin/group-texts").set(a3)).status).toBe(403);
      const ai: any = await executeAdminAiTool("list_group_texts", {}, { adminId: ins.insertId, readOnly: true });
      expect(ai.data?.groups ?? []).toHaveLength(0); // sees nothing
      expect(ai.data?.lines ?? []).toHaveLength(0);
    } finally {
      await pool.query(`DELETE FROM admin_sessions WHERE admin_id = ?`, [ins.insertId]);
      await pool.query(`DELETE FROM admins WHERE id = ?`, [ins.insertId]);
    }
    expect((await request(app).get("/api/admin/group-texts")).status).toBe(401);
    await pool.query(`DELETE FROM admin_sessions WHERE admin_id = ? AND user_agent = ?`, [lecca.id, `vitest-group-${R}`]);
  });

  it("a different text from a group member on the 1:1 line still reaches the 1:1 inbox", async () => {
    const res = await request(app).post("/api/webhooks/twilio/sms").type("form")
      .send({ From: D, To: LINE, Body: "private question", MessageSid: `SMvitest${R}2` });
    expect(res.status).toBe(200);
    const [rows] = await pool.query<RowDataPacket[]>(`SELECT conversation_id FROM conversation_messages WHERE provider_message_id = ?`, [`SMvitest${R}2`]);
    expect(rows).toHaveLength(1);
  });

  it("line turned off: existing groups are read-only, replies still arrive", async () => {
    const auth = { Authorization: `Bearer ${token}` };
    const g = await groupBySid(CH(6));
    await pool.query(`UPDATE admin_phone_numbers SET group_texting_enabled = 0 WHERE id = ?`, [lineId]);
    try {
      const send = await request(app).post(`/api/admin/group-texts/${g!.id}/messages`).set(auth).send({ body: "should not go" });
      expect(send.status).toBe(400);
      expect(send.body.code).toBe("line_disabled");
      expect((await request(app).post(`/api/admin/group-texts/${g!.id}/members`).set(auth).send({ phone: B })).body.code).toBe("line_disabled");
      expect(calls).not.toContain("send:should not go");
      await hook({ EventType: "onMessageAdded", ConversationSid: CH(6), MessageSid: `IMvitest${R}70`, Author: A, Body: "still here" });
      const [m] = await pool.query<RowDataPacket[]>(`SELECT id FROM conversation_messages WHERE provider_message_id = ?`, [`IMvitest${R}70`]);
      expect(m).toHaveLength(1);
      const d = await request(app).get(`/api/admin/group-texts/${g!.id}`).set(auth);
      expect(d.body.group.line_enabled).toBe(false);
    } finally {
      await pool.query(`UPDATE admin_phone_numbers SET group_texting_enabled = 1 WHERE id = ?`, [lineId]);
    }
  });

  it("check-members flags our own line, bad numbers and STOP before a group is created", async () => {
    await pool.query(`INSERT IGNORE INTO sms_opt_outs (phone_last10, phone, keyword, source) VALUES (?, ?, 'STOP', 'vitest')`, [D.slice(-10), D]);
    const res = await request(app)
      .post("/api/admin/group-texts/check-members")
      .set("Authorization", `Bearer ${token}`)
      .send({ phones: [A, LINE, "800-555-0101", D] });
    expect(res.status).toBe(200);
    const by = Object.fromEntries(res.body.members.map((m: any) => [m.input, m]));
    expect(by[A]).toMatchObject({ valid: true, own_line: false, opted_out: false });
    expect(by[LINE]).toMatchObject({ valid: true, own_line: true });
    expect(by["800-555-0101"]).toMatchObject({ valid: false, e164: null });
    expect(by[D].opted_out).toBe(true);
    await pool.query(`DELETE FROM sms_opt_outs WHERE phone_last10 = ? AND source = 'vitest'`, [D.slice(-10)]);
    expect((await request(app).post("/api/admin/group-texts/check-members").send({ phones: [A] })).status).toBe(401);
  });

  it("ATLAS: list, then send is dry-run first", async () => {
    const list: any = await executeAdminAiTool("list_group_texts", { search: "vitest group" }, { adminId: CESAR, readOnly: true });
    expect(list.ok).toBe(true);
    const gid = list.data.groups[0].id;
    const dry: any = await executeAdminAiTool("send_group_text", { group_id: gid, body: "dry" }, { adminId: CESAR, readOnly: false });
    expect(dry.dry_run).toBe(true);
    expect(calls).not.toContain("send:dry");
    const sent: any = await executeAdminAiTool("send_group_text", { group_id: gid, body: "real", ...OK }, { adminId: CESAR, readOnly: false });
    expect(sent.ok).toBe(true);
    expect(calls).toContain("send:real");
    const ro: any = await executeAdminAiTool("send_group_text", { group_id: gid, body: "x", ...OK }, { adminId: CESAR, readOnly: true });
    expect(ro.ok).toBe(false);
  });

  it("ATLAS: update_group_text (rename, add/remove member, close blocks sends, reopen) — every write dry-runs first", async () => {
    const list: any = await executeAdminAiTool("list_group_texts", { search: "vitest group" }, { adminId: CESAR, readOnly: true });
    const gid = list.data.groups[0].id;
    const call = (args: Record<string, unknown>, confirm = true) =>
      executeAdminAiTool("update_group_text", { group_id: gid, ...args, ...(confirm ? OK : {}) }, { adminId: CESAR, readOnly: false }) as Promise<any>;

    const dryRename = await call({ action: "rename", name: "vitest group renamed" }, false);
    expect(dryRename.dry_run).toBe(true);
    expect((await groupById(gid)).group_name).not.toBe("vitest group renamed");
    expect((await call({ action: "rename", name: "vitest group renamed" })).ok).toBe(true);
    expect((await groupById(gid)).group_name).toBe("vitest group renamed");

    const NEW = `+1951555${R}`;
    const dryAdd = await call({ action: "add_member", phone: NEW }, false);
    expect(dryAdd).toMatchObject({ dry_run: true, preview: { phone: NEW } });
    expect((await call({ action: "add_member", phone: "800-555-0101" }, false)).ok).toBe(false); // same checks as the real add
    expect((await call({ action: "add_member", phone: NEW })).ok).toBe(true);
    const detail: any = await executeAdminAiTool("list_group_texts", { group_id: gid }, { adminId: CESAR, readOnly: true });
    const added = detail.data.group.members.find((m: any) => m.phone_e164 === NEW && !m.removed);
    expect(added).toBeTruthy();
    expect((await call({ action: "remove_member", member_id: 999999999 }, false)).ok).toBe(false);
    expect((await call({ action: "remove_member", member_id: added.id })).ok).toBe(true);

    expect((await call({ action: "close" })).ok).toBe(true);
    const blocked: any = await executeAdminAiTool("send_group_text", { group_id: gid, body: "closed?" }, { adminId: CESAR, readOnly: false });
    expect(blocked.ok).toBe(false); // the dry-run already reports what the send would refuse
    expect(String(blocked.message || blocked.error)).toMatch(/closed/i);
    const forced: any = await executeAdminAiTool("send_group_text", { group_id: gid, body: "closed?", ...OK }, { adminId: CESAR, readOnly: false });
    expect(forced.ok).toBe(false);
    expect(calls).not.toContain("send:closed?");
    expect((await call({ action: "reopen" })).ok).toBe(true);

    const bad: any = await executeAdminAiTool("send_group_text", { group_id: gid, body: "x", media_url: "http://insecure" }, { adminId: CESAR, readOnly: false });
    expect(bad.ok).toBe(false);
    const ro: any = await executeAdminAiTool("update_group_text", { group_id: gid, action: "close", ...OK }, { adminId: CESAR, readOnly: true });
    expect(ro.ok).toBe(false);
    const [audit] = await pool.query<RowDataPacket[]>(
      `SELECT action FROM audit_logs WHERE entity_type = 'conversation' AND entity_id = ? AND action LIKE 'group_text.%'`,
      [gid],
    );
    expect(audit.map((r) => r.action)).toEqual(expect.arrayContaining(["group_text.updated", "group_text.member_added", "group_text.member_removed"]));
    await pool.query(`DELETE FROM sms_opt_outs WHERE phone_last10 = ?`, [NEW.slice(-10)]);
  });

  it("ATLAS: list_group_texts by client_id; super admins also see every line's state", async () => {
    const [[m]] = await pool.query<RowDataPacket[]>(
      `SELECT gm.client_id FROM conversation_group_members gm JOIN conversations cv ON cv.id = gm.conversation_id
       WHERE cv.ofg_number_id = ? AND gm.client_id IS NOT NULL LIMIT 1`,
      [lineId],
    );
    if (m) {
      const byClient: any = await executeAdminAiTool("list_group_texts", { client_id: Number(m.client_id) }, { adminId: CESAR, readOnly: true });
      expect(byClient.data.groups.every((g: any) => g.members.some((x: any) => x.client_id === Number(m.client_id)))).toBe(true);
    }
    const none: any = await executeAdminAiTool("list_group_texts", { client_id: 2147483000 }, { adminId: CESAR, readOnly: true });
    expect(none.data.groups).toHaveLength(0);
    const [[me]] = await pool.query<RowDataPacket[]>(`SELECT role FROM admins WHERE id = ?`, [CESAR]);
    if (me.role === "super_admin") {
      expect(none.data.all_lines.some((l: any) => l.ofg_number_id === lineId && l.enabled === true)).toBe(true);
    }
  });
});
