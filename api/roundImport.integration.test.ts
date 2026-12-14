/** CRC round import: parsing, preview, silent apply (stage + schedule), skips. Own fixture clients only. */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool, RowDataPacket } from "mysql2/promise";
import { parseCsvText, parseImportDate, roundImportSchedule, roundImportExtendedDates, roundImportNextRound, runRoundImport, executeAdminAiTool, setRoundCompleted } from "./index";
import { cleanupIntegrationTestClients, createIntegrationTestPool } from "./testDbCleanup";

const RUN = `vri${Date.now()}`;
const CESAR = 90001;
let pool: Pool;
const ids: Record<string, number> = {};
const email = (k: string) => `${RUN}-${k}@example.test`;

async function client(k: string, stage: string, status = "active", phone: string | null = null) {
  const [c] = await pool.query<any>(
    `INSERT INTO clients (first_name, last_name, email, phone, status, pipeline_stage) VALUES ('Round', ?, ?, ?, ?, ?)`,
    [k, email(k), phone, status, stage],
  );
  ids[k] = Number(c.insertId);
  await pool.query(`INSERT INTO credit_repair_cases (client_id, pipeline_stage, status) VALUES (?, ?, 'active')`, [ids[k], stage]);
}

beforeAll(async () => {
  pool = createIntegrationTestPool();
  await client("a", "round_5");
  await client("b", "round_3");
  await client("c", "round_5", "cancelled");
  await client("p", "round_1", "active", `+1555${String(Date.now()).slice(-7)}`);
  await client("d", "round_3");
  await client("e", "round_2");
  await client("f", "round_5");
  await client("g", "round_5");
  await client("h", "round_1");
  await client("x", "round_5");
  await client("y", "round_5");
  await pool.query(`INSERT INTO client_round_reports (client_id, round_number) VALUES (?, 9)`, [ids.x]);
  await pool.query(`INSERT INTO client_round_reports (client_id, round_number) VALUES (?, 11)`, [ids.g]);
  await pool.query(`INSERT INTO client_round_reports (client_id, round_number) VALUES (?, 4)`, [ids.f]);
}, 60_000);

afterAll(async () => {
  const all = Object.values(ids);
  await pool.query(`DELETE FROM client_round_reports WHERE client_id IN (?)`, [all]);
  await pool.query(`DELETE s FROM case_round_schedules s JOIN credit_repair_cases c ON c.id = s.case_id WHERE c.client_id IN (?)`, [all]);
  await pool.query(`DELETE FROM credit_repair_cases WHERE client_id IN (?)`, [all]);
  // Stored JSON is normalized ("client_id": 1, with a space) — match by value, not text.
  for (const k of ["a", "x"]) {
    await pool.query(
      `DELETE FROM audit_logs WHERE action = 'clients.round_import'
       AND JSON_CONTAINS(JSON_EXTRACT(changes_json, '$.rows[*].client_id'), CAST(? AS JSON))`,
      [String(ids[k])],
    );
  }
  await cleanupIntegrationTestClients(pool, { runId: RUN, clientIds: all });
  await pool.end();
}, 60_000);

describe("round import helpers", () => {
  it("parses quoted CSV, BOM, CRLF and blank lines", () => {
    expect(parseCsvText('﻿email,round\r\n"a, b@x.com",3\r\n\r\nc@x.com,"R""2"\n')).toEqual([
      ["email", "round"],
      ["a, b@x.com", "3"],
      ["c@x.com", 'R"2'],
    ]);
  });
  it("dates: MM/DD/YYYY and ISO; rejects impossible dates", () => {
    expect(parseImportDate("07/15/2026")).toBe("2026-07-15");
    expect(parseImportDate("2026-7-5")).toBe("2026-07-05");
    expect(parseImportDate("02/30/2026")).toBeNull();
    expect(parseImportDate("tomorrow")).toBeNull();
  });
  it("schedule: start + 30 days per round", () => {
    expect(roundImportSchedule("2026-07-15")).toEqual({
      round_1_date: "2026-08-14", round_2_date: "2026-09-13", round_3_date: "2026-10-13", round_4_date: "2026-11-12", round_5_date: "2026-12-12",
    });
  });
});

describe("round import: rounds after 5", () => {
  it("extended dates follow start + 30 × round, capped at 24", () => {
    expect(roundImportExtendedDates("2026-01-01", 8)).toEqual({ "6": "2026-06-30", "7": "2026-07-30", "8": "2026-08-29" });
    expect(Object.keys(roundImportExtendedDates("2026-01-01", 99)).pop()).toBe("24");
    expect(roundImportExtendedDates("2026-01-01", 5)).toEqual({});
  });
  it("next round: first end date on/after today, else the last one", () => {
    const sch = roundImportSchedule("2026-01-01");
    const ext = roundImportExtendedDates("2026-01-01", 10);
    expect(roundImportNextRound(sch, ext, "2026-08-01")).toEqual({ round: 8, date: "2026-08-29" });
    expect(roundImportNextRound(sch, ext, "2030-01-01")).toEqual({ round: 10, date: "2026-10-28" });
    expect(roundImportNextRound(null, ext)).toBeNull();
  });

  it("Cesar's 49: R9 client (R9 report) imports, saves R6–R10 dates, extends the program, keeps later dates", async () => {
    const row = `email,round,start_date\n${email("x")},9,01/01/2026`;
    const dry = await runRoundImport(row, { apply: false, adminId: CESAR });
    if (!dry.ok) throw new Error(dry.error);
    expect(dry.rows[0]).toMatchObject({
      status: "change",
      to_stage: "round_5",
      max_rounds: { from: 5, to: 10 },
      extended_dates: { "6": "2026-06-30", "10": "2026-10-28" },
      reason: expect.stringContaining("Program extended from 5 to 10"),
    });
    const out = await runRoundImport(row, { apply: true, adminId: CESAR });
    if (!out.ok) throw new Error(out.error);
    expect(out.summary).toMatchObject({ applied: 1, failed: 0 });
    const [[k]] = await pool.query<RowDataPacket[]>(`SELECT max_rounds FROM credit_repair_cases WHERE client_id = ?`, [ids.x]);
    expect(Number(k.max_rounds)).toBe(10);
    const ext = async () => {
      const [[sch]] = await pool.query<RowDataPacket[]>(
        `SELECT s.extended_dates_json ext FROM case_round_schedules s JOIN credit_repair_cases c ON c.id = s.case_id WHERE c.client_id = ?`,
        [ids.x],
      );
      return typeof sch.ext === "string" ? JSON.parse(sch.ext) : sch.ext;
    };
    expect(await ext()).toEqual({ "6": "2026-06-30", "7": "2026-07-30", "8": "2026-08-29", "9": "2026-09-28", "10": "2026-10-28" });
    // A later round saved elsewhere (e.g. Round completed) survives a re-import.
    await pool.query(
      `UPDATE case_round_schedules s JOIN credit_repair_cases c ON c.id = s.case_id
       SET s.extended_dates_json = JSON_SET(s.extended_dates_json, '$."15"', '2030-01-01') WHERE c.client_id = ?`,
      [ids.x],
    );
    await runRoundImport(`email,round,start_date\n${email("x")},9,02/01/2026`, { apply: true, adminId: CESAR });
    expect(await ext()).toMatchObject({ "6": "2026-07-31", "10": "2026-11-28", "15": "2030-01-01" });
  });

  it("round > 5 without start_date: board + program only, and says how to get the dates", async () => {
    const out = await runRoundImport(`email,round\n${email("y")},7`, { apply: false, adminId: CESAR });
    if (!out.ok) throw new Error(out.error);
    expect(out.rows[0]).toMatchObject({ status: "change", extended_dates: null, next_round: null, max_rounds: { from: 5, to: 8 } });
    expect(out.rows[0].reason).toContain("Add start_date");
  });
});

describe("runRoundImport", () => {
  const csv = () =>
    [
      "Email,Phone,Round,Start_Date",
      `${email("a")},,2,07/15/2026`,
      `${email("b")},,3,`,
      `${email("c")},,1,01/01/2026`,
      `,${"(555) " + "000-0000"},4,`,
      `nobody-${RUN}@example.test,,2,`,
      `${email("a")},,4,`,
      `${email("b")},,0,`,
    ].join("\n");

  it("preview classifies every row and writes nothing", async () => {
    const out = await runRoundImport(csv(), { apply: false, adminId: CESAR });
    if (!out.ok) throw new Error(out.error);
    const by = (line: number) => out.rows.find((r) => r.line === line)!;
    expect(by(2)).toMatchObject({ status: "change", from_stage: "round_5", to_stage: "round_2", start_date: "2026-07-15" });
    expect(by(3)).toMatchObject({ status: "same" });
    expect(by(4)).toMatchObject({ status: "skipped" });
    expect(by(6).status).toBe("unmatched");
    expect(by(7)).toMatchObject({ status: "skipped" });
    expect(by(8).status).toBe("invalid");
    const [[a]] = await pool.query<RowDataPacket[]>(`SELECT pipeline_stage FROM clients WHERE id = ?`, [ids.a]);
    expect(a.pipeline_stage).toBe("round_5");
  });

  it("apply: stage + schedule updated silently, audited; cancelled untouched", async () => {
    const out = await runRoundImport(csv(), { apply: true, adminId: CESAR });
    if (!out.ok) throw new Error(out.error);
    expect(out.summary.applied).toBe(1);
    const [[a]] = await pool.query<RowDataPacket[]>(`SELECT pipeline_stage FROM clients WHERE id = ?`, [ids.a]);
    expect(a.pipeline_stage).toBe("round_2");
    const [[s]] = await pool.query<RowDataPacket[]>(
      `SELECT DATE_FORMAT(s.round_1_date,'%Y-%m-%d') r1, s.interval_days, s.last_sent_at FROM case_round_schedules s JOIN credit_repair_cases c ON c.id = s.case_id WHERE c.client_id = ?`,
      [ids.a],
    );
    expect(s).toMatchObject({ r1: "2026-08-14", interval_days: 30, last_sent_at: null });
    const [[cx]] = await pool.query<RowDataPacket[]>(`SELECT pipeline_stage FROM clients WHERE id = ?`, [ids.c]);
    expect(cx.pipeline_stage).toBe("round_5");
    const [[n]] = await pool.query<RowDataPacket[]>(`SELECT COUNT(*) n FROM admin_notifications WHERE created_at > NOW() - INTERVAL 1 MINUTE AND body LIKE ?`, [`%${RUN}%`]);
    expect(Number(n.n)).toBe(0);
  });

  it("never moves the board below an already-published report", async () => {
    const out = await runRoundImport(`email,round\n${email("f")},2`, { apply: false, adminId: CESAR });
    if (!out.ok) throw new Error(out.error);
    expect(out.rows[0]).toMatchObject({ status: "skipped", reason: expect.stringContaining("Round 4 report") });
  });

  it("bad header is rejected; MCP previews and is release-manager only", async () => {
    expect(await runRoundImport("name,foo\nx,y", { apply: false, adminId: CESAR })).toMatchObject({ ok: false });
    const dry: any = await executeAdminAiTool("import_client_rounds", { csv: csv() }, { adminId: CESAR });
    expect(dry).toMatchObject({ ok: true, dry_run: true, preview: { warning: expect.stringContaining("DESTRUCTIVE") } });
    const { adminAiToolAnnotations } = await import("./index");
    expect(adminAiToolAnnotations("import_client_rounds")).toMatchObject({ destructiveHint: true, readOnlyHint: false });
    expect(adminAiToolAnnotations("set_round_completed")).toMatchObject({ destructiveHint: true, readOnlyHint: false });
    const [[staff]] = await pool.query<RowDataPacket[]>(
      `SELECT id FROM admins WHERE status = 'active' AND role IN ('admin','super_admin') AND id NOT IN (30001, 90001, 150002) AND email NOT LIKE '%example.test' LIMIT 1`,
    );
    if (staff) {
      const r: any = await executeAdminAiTool("import_client_rounds", { csv: csv() }, { adminId: Number(staff.id) });
      expect(r).toMatchObject({ ok: false, error: "forbidden" });
    }
  });
});

describe("setRoundCompleted (Simula finished round N on date X)", () => {
  it("preview: round N = date, later rounds +30 each, earlier back-filled, board → N+1; nothing saved", async () => {
    const r = await setRoundCompleted({ clientId: ids.d, round: 3, completedOn: "12/03/2026", adminId: CESAR, apply: false, via: "mcp" });
    if ("code" in r) throw new Error(r.error);
    expect(r.preview).toMatchObject({ round: 3, completed_on: "2026-12-03", from_stage: "round_3", to_stage: "round_4" });
    expect(r.preview.schedule_after).toEqual({
      round_1_date: "2026-10-04", round_2_date: "2026-11-03", round_3_date: "2026-12-03", round_4_date: "2027-01-02", round_5_date: "2027-02-01",
    });
    const [[c]] = await pool.query<RowDataPacket[]>(`SELECT pipeline_stage FROM clients WHERE id = ?`, [ids.d]);
    expect(c.pipeline_stage).toBe("round_3");
  });

  it("apply: saves silently, keeps existing earlier dates, audited", async () => {
    await setRoundCompleted({ clientId: ids.d, round: 3, completedOn: "2026-12-03", adminId: CESAR, apply: true, via: "panel" });
    const r = await setRoundCompleted({ clientId: ids.d, round: 4, completedOn: "2027-01-05", adminId: CESAR, apply: true, via: "panel" });
    if ("code" in r) throw new Error(r.error);
    const [[s]] = await pool.query<RowDataPacket[]>(
      `SELECT DATE_FORMAT(round_3_date,'%Y-%m-%d') r3, DATE_FORMAT(round_4_date,'%Y-%m-%d') r4, DATE_FORMAT(round_5_date,'%Y-%m-%d') r5, last_sent_at
       FROM case_round_schedules s JOIN credit_repair_cases c ON c.id = s.case_id WHERE c.client_id = ?`,
      [ids.d],
    );
    expect(s).toMatchObject({ r3: "2026-12-03", r4: "2027-01-05", r5: "2027-02-04", last_sent_at: null });
    const [[c]] = await pool.query<RowDataPacket[]>(`SELECT pipeline_stage FROM clients WHERE id = ?`, [ids.d]);
    expect(c.pipeline_stage).toBe("round_5");
    const [[a]] = await pool.query<RowDataPacket[]>(`SELECT COUNT(*) n FROM audit_logs WHERE action = 'client.round_completed' AND entity_id = ?`, [ids.d]);
    expect(Number(a.n)).toBe(2);
    await pool.query(`DELETE FROM audit_logs WHERE action = 'client.round_completed' AND entity_id IN (?, ?)`, [ids.d, ids.e]);
  });

  it("refuses bad round/date, cancelled clients and unknown clients", async () => {
    const bad = (o: Partial<Parameters<typeof setRoundCompleted>[0]>) =>
      setRoundCompleted({ clientId: ids.e, round: 2, completedOn: "2026-12-03", adminId: CESAR, apply: false, via: "mcp", ...o }) as Promise<any>;
    expect((await bad({ round: 25 })).code).toBe("invalid_round");
    expect((await bad({ round: 0 })).code).toBe("invalid_round");
    expect((await bad({ completedOn: "13/45/2026" })).code).toBe("invalid_date");
    expect((await bad({ clientId: ids.c })).code).toBe("cancelled");
    expect((await bad({ clientId: 999999999 })).code).toBe("not_found");
    expect((await bad({ clientId: ids.f, round: 2 })).code).toBe("reports_ahead");
  });

  it("MCP: several clients in one preview; apply needs CONFIRM", async () => {
    const dry: any = await executeAdminAiTool("set_round_completed", { client_ids: [ids.e, 999999999], round: 2, completed_on: "12/03/2026" }, { adminId: CESAR });
    expect(dry).toMatchObject({ ok: true, dry_run: true, preview: { will_update: 1, problems: 1, warning: expect.stringContaining("DESTRUCTIVE") } });
    expect(dry.message).toContain("no undo");
    const done: any = await executeAdminAiTool("set_round_completed", { client_id: ids.e, round: 2, completed_on: "12/03/2026", confirm: true, confirm_phrase: "CONFIRM" }, { adminId: CESAR });
    expect(done).toMatchObject({ ok: true, data: { applied: true, updated: 1 } });
    await pool.query(`DELETE FROM audit_logs WHERE action = 'client.round_completed' AND entity_id = ?`, [ids.e]);
  });
});

describe("setRoundCompleted: extended programs (Rounds 6–24)", () => {
  it("Hugo case: report R11, finished 11/18 → R12 ends 12/18; board stays R5; program extended; extended dates saved", async () => {
    const [[before]] = await pool.query<RowDataPacket[]>(`SELECT max_rounds FROM credit_repair_cases WHERE client_id = ?`, [ids.g]);
    const r = await setRoundCompleted({ clientId: ids.g, round: 11, completedOn: "11/18/2026", adminId: CESAR, apply: true, via: "mcp" });
    if ("code" in r) throw new Error(r.error);
    expect(r.preview).toMatchObject({ round: 11, from_stage: "round_5", to_stage: "round_5" });
    expect(r.preview.schedule_after.round_11_date).toBe("2026-11-18");
    expect(r.preview.schedule_after.round_12_date).toBe("2026-12-18");
    expect(r.preview.note).toContain("Board stays on Round 5");
    const [[cs]] = await pool.query<RowDataPacket[]>(`SELECT max_rounds FROM credit_repair_cases WHERE client_id = ?`, [ids.g]);
    expect(Number(cs.max_rounds)).toBeGreaterThanOrEqual(Math.max(12, Number(before.max_rounds)));
    const [[s]] = await pool.query<RowDataPacket[]>(
      `SELECT s.extended_dates_json ext, DATE_FORMAT(s.round_5_date,'%Y-%m-%d') r5 FROM case_round_schedules s JOIN credit_repair_cases c ON c.id = s.case_id WHERE c.client_id = ?`,
      [ids.g],
    );
    const ext = typeof s.ext === "string" ? JSON.parse(s.ext) : s.ext;
    expect(ext).toMatchObject({ "11": "2026-11-18", "12": "2026-12-18" });
    expect(s.r5).toBe("2026-05-22"); // back-filled 30 days apart: 11/18 − 6×30 days
  });

  it("a later call only shifts that round onward and keeps earlier extended dates", async () => {
    const r = await setRoundCompleted({ clientId: ids.g, round: 12, completedOn: "2026-12-20", adminId: CESAR, apply: true, via: "panel" });
    if ("code" in r) throw new Error(r.error);
    const [[s]] = await pool.query<RowDataPacket[]>(
      `SELECT s.extended_dates_json ext FROM case_round_schedules s JOIN credit_repair_cases c ON c.id = s.case_id WHERE c.client_id = ?`,
      [ids.g],
    );
    const ext = typeof s.ext === "string" ? JSON.parse(s.ext) : s.ext;
    expect(ext).toMatchObject({ "11": "2026-11-18", "12": "2026-12-20", "13": "2027-01-19" });
    await pool.query(`DELETE FROM audit_logs WHERE action = 'client.round_completed' AND entity_id = ?`, [ids.g]);
  });
});

describe("MCP round visibility (get_client, list_round_schedule by client, list_upcoming_round_ends)", () => {
  const run = (name: string, args: Record<string, unknown>) => executeAdminAiTool(name, args, { adminId: CESAR }) as Promise<any>;
  const todayPlus = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);

  beforeAll(async () => {
    // Round 1 finished 25 days ago → Round 2 ends in 5 days.
    const r = await setRoundCompleted({ clientId: ids.h, round: 1, completedOn: todayPlus(-25), adminId: CESAR, apply: true, via: "mcp" });
    if ("code" in r) throw new Error(r.error);
    await pool.query(`INSERT INTO client_crc_blocks (client_id, reason) VALUES (?, 'billing_lapsed')`, [ids.h]);
  }, 60_000);
  afterAll(async () => {
    await pool.query(`DELETE FROM client_crc_blocks WHERE client_id = ?`, [ids.h]);
    await pool.query(`DELETE FROM audit_logs WHERE action = 'client.round_completed' AND entity_id = ?`, [ids.h]);
  });

  it("get_client includes round dates, the next round end and CRC blocks", async () => {
    const r = await run("get_client", { client_id: ids.h });
    expect(r.ok).toBe(true);
    expect(r.data.round_schedule.next_round_end).toMatchObject({ round: 2, date: todayPlus(5), days_left: 5 });
    expect(r.data.round_schedule.last_round_end).toMatchObject({ round: 1, date: todayPlus(-25) });
    expect(r.data.block_status.crc_blocks.map((b: any) => b.reason)).toEqual(["billing_lapsed"]);
  });

  it("list_round_schedule works with client_id; unknown client is not_found", async () => {
    const r = await run("list_round_schedule", { client_id: ids.h });
    expect(r.ok).toBe(true);
    expect(JSON.stringify(r.data)).toContain(todayPlus(5));
    expect((await run("list_round_schedule", { client_id: 999999999 })).error).toBe("not_found");
  });

  it("extended rounds show up in the schedule (Round 12 from the Hugo case)", async () => {
    const r = await run("get_client", { client_id: ids.g });
    expect(r.data.round_schedule.dates["12"]).toBe("2026-12-20");
  });

  it("list_upcoming_round_ends: window, sort, blocked filter and validation", async () => {
    const wk = await run("list_upcoming_round_ends", { days: 7 });
    const mine = wk.data.clients.find((c: any) => c.client_id === ids.h);
    expect(mine).toMatchObject({ round: 2, date: todayPlus(5), days_left: 5, blocked: ["billing_lapsed"], overdue: false });
    const daysLeft = wk.data.clients.map((c: any) => c.days_left);
    expect(daysLeft).toEqual([...daysLeft].sort((a, b) => a - b));
    expect(wk.data.clients.every((c: any) => c.days_left <= 7)).toBe(true);
    expect((await run("list_upcoming_round_ends", { days: 3 })).data.clients.some((c: any) => c.client_id === ids.h)).toBe(false);
    expect((await run("list_upcoming_round_ends", { days: 7, blocked: false })).data.clients.some((c: any) => c.client_id === ids.h)).toBe(false);
    expect((await run("list_upcoming_round_ends", { days: 7, blocked: true })).data.clients.every((c: any) => c.blocked.length > 0)).toBe(true);
    expect((await run("list_upcoming_round_ends", { days: 999 })).data.window_days).toBe(60);
  });
});
