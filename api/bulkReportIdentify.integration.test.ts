/**
 * Bulk report upload / Chrome extension — identifyBulkReportPdf against the real tables with
 * generated PDFs and own fixture clients only (read-only endpoint: nothing else is written).
 */
import "dotenv/config";
import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "mysql2/promise";
import { PDFDocument, StandardFonts } from "pdf-lib";
import request from "supertest";
import { createServer, createSession, identifyBulkReportPdf } from "./index";
import { cleanupIntegrationTestClients, createIntegrationTestPool } from "./testDbCleanup";

const RUN = `vbr${Date.now()}`;
// Names must be letters only (digits are stripped from name tokens).
const letters = () => Array.from(crypto.randomBytes(9), (b) => String.fromCharCode(97 + (b % 26))).join("");
const LAST = `Zq${letters()}`;
const TWIN_LAST = `Zt${letters()}`;
const IMP_LAST = `Zi${letters()}`;
let pool: Pool;
const ids: Record<string, number> = {};

async function pdf(lines: string[]): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  lines.forEach((l, i) => page.drawText(l, { x: 40, y: 750 - i * 16, size: 11, font }));
  return Buffer.from(await doc.save());
}
const report = (name: string, extra: string[] = []) =>
  pdf(["Credit Scores", "Personal Information", "Credit Report Date", "Name", "12/03/2026 12/03/2026 12/03/2026", name, ...extra]);

async function client(first: string, last: string, stage: string, withCase: boolean, zip: string | null = null) {
  const [c] = await pool.query<any>(
    `INSERT INTO clients (first_name, last_name, email, status, pipeline_stage, zip) VALUES (?, ?, ?, 'active', ?, ?)`,
    [first, last, `${RUN}-${Object.keys(ids).length}-${letters()}@example.test`, stage, zip],
  );
  const id = Number(c.insertId);
  if (withCase) {
    await pool.query(`INSERT INTO credit_repair_cases (client_id, status, pipeline_stage, max_rounds) VALUES (?, 'active', ?, 5)`, [id, stage]);
  }
  return id;
}

beforeAll(async () => {
  pool = createIntegrationTestPool();
  ids.main = await client("Marisol", LAST, "round_3", true, "92660");
  ids.noCase = await client("Ofelia", LAST, "round_2", false);
  ids.twinA = await client("Renata", TWIN_LAST, "round_2", true);
  ids.twinB = await client("Renata", TWIN_LAST, "round_2", true);
  // Moved to Round 5 by the round import, nothing published in the CRM (Lecca, Dec 9).
  ids.imported = await client("Evangelina", IMP_LAST, "round_5", true);
}, 60_000);

afterAll(async () => {
  const all = Object.values(ids);
  await pool.query(`DELETE FROM credit_file_extractions WHERE client_id IN (?)`, [all]);
  await pool.query(`DELETE FROM round_report_source_pdfs WHERE session_id IN (SELECT id FROM report_wizard_sessions WHERE client_id IN (?))`, [all]);
  await pool.query(`DELETE FROM report_wizard_sessions WHERE client_id IN (?)`, [all]);
  await pool.query(`DELETE FROM credit_repair_cases WHERE client_id IN (?)`, [all]);
  await cleanupIntegrationTestClients(pool, { runId: RUN, clientIds: all });
  await pool.end();
}, 60_000);

describe("identifyBulkReportPdf", () => {
  it("name in the report → sure match; ZIP adds confidence; no earlier round → blocker", async () => {
    const buf = await report(`MARISOL A ${LAST.toUpperCase()}`, ["123 MAIN ST NEWPORT BEACH CA 92660"]);
    const r = await identifyBulkReportPdf(pool, { buffer: buf, originalname: "Ultra 4K 3B Report.pdf" });
    expect(r.complete).toBe(true);
    expect(r.duplicate).toBeNull();
    const c = r.candidates[0];
    expect(c.client_id).toBe(ids.main);
    expect(c.reasons).toEqual(expect.arrayContaining(["name_in_pdf", "zip"]));
    expect(r.sure).toBe(true);
    expect(c.needs_before).toBe(false);
    // Round 3 with nothing published to compare against: must not start from bulk.
    expect(c.blocker).toMatch(/earlier round|not available/i);
    // A client without an active case is never a candidate.
    expect(r.candidates.map((x) => x.client_id)).not.toContain(ids.noCase);
  });

  it("blocker codes: a future round is 'not_yet' (a catch-up batch unlocks it in order)", async () => {
    const buf = await report(`MARISOL ${LAST.toUpperCase()}`);
    const r = await identifyBulkReportPdf(pool, { buffer: buf, originalname: `R5_Marisol ${LAST}.pdf` });
    const c = r.candidates.find((x) => x.client_id === ids.main)!;
    expect(c.round_number).toBe(5);
    expect(c.blocker_code).toBe("not_yet");
    // Round 3 is the client's next round but nothing earlier is published: also "not_yet".
    const r3 = await identifyBulkReportPdf(pool, { buffer: buf, originalname: `R3_Marisol ${LAST}.pdf` });
    expect(r3.candidates.find((x) => x.client_id === ids.main)!.blocker_code).toBe("not_yet");
    // Round 1 has no blocker at all.
    const r1 = await identifyBulkReportPdf(pool, { buffer: buf, originalname: `R1_Marisol ${LAST}.pdf` });
    expect(r1.candidates.find((x) => x.client_id === ids.main)!.blocker_code).toBeNull();
  });

  it("a round above the case's maximum is never relabeled", async () => {
    const buf = await report(`MARISOL ${LAST.toUpperCase()}`);
    const r = await identifyBulkReportPdf(pool, { buffer: buf, originalname: `R7_Marisol ${LAST}.pdf` });
    const c = r.candidates.find((x) => x.client_id === ids.main)!;
    expect(c.round_number).toBe(7);
    expect(c.blocker_code).toBe("over_max");
    expect(c.blocker).toMatch(/allows 5 rounds/);
  });

  it("catch-up drafts default to a silent publish; a normal recent draft still notifies", async () => {
    const app = createServer();
    const [[a]] = await pool.query<any>(`SELECT id, email FROM admins WHERE status = 'active' AND role IN ('admin','super_admin') ORDER BY id LIMIT 1`);
    const token = await createSession("admin", a.id, a.email, "127.0.0.1", `vitest-${RUN}`);
    const [[cs]] = await pool.query<any>(`SELECT id FROM credit_repair_cases WHERE client_id = ? LIMIT 1`, [ids.main]);
    const recent = new Date(Date.now() - 3 * 86400_000).toISOString().slice(0, 10);
    const data = JSON.stringify({ reportDate: { before: recent, after: recent } });
    const mk = async (opts: object) => {
      const [ins] = await pool.query<any>(
        `INSERT INTO report_wizard_sessions (case_id, client_id, round_number, status, options_json, reviewed_json, created_by_admin_id) VALUES (?, ?, 2, 'review', ?, ?, ?)`,
        [cs.id, ids.main, JSON.stringify(opts), data, a.id],
      );
      return Number(ins.insertId);
    };
    const catchUp = await mk({ catch_up_until: 8 });
    const normal = await mk({});
    const d1 = await request(app).get(`/api/admin/report-wizard/sessions/${catchUp}/notify-default`).set("Authorization", `Bearer ${token}`);
    expect(d1.body.notify_client).toBe(false);
    expect(d1.body.reasons.join(" ")).toMatch(/Round 8 is the newest/);
    await pool.query(`DELETE FROM report_wizard_sessions WHERE id = ?`, [catchUp]);
    const d2 = await request(app).get(`/api/admin/report-wizard/sessions/${normal}/notify-default`).set("Authorization", `Bearer ${token}`);
    expect(d2.body.notify_client).toBe(true);
    await pool.query(`UPDATE admin_sessions SET is_active = 0 WHERE user_agent = ?`, [`vitest-${RUN}`]);
  });

  it("real create route: a catch-up draft stores catch_up_until and defaults to silent; a bad value is ignored", async () => {
    const app = createServer();
    const [[a]] = await pool.query<any>(`SELECT id, email FROM admins WHERE status = 'active' AND role IN ('admin','super_admin') ORDER BY id LIMIT 1`);
    const token = await createSession("admin", a.id, a.email, "127.0.0.1", `vitest-${RUN}-create`);
    const [[cs]] = await pool.query<any>(`SELECT id FROM credit_repair_cases WHERE client_id = ? LIMIT 1`, [ids.main]);
    const make = async (fields: Record<string, string>) => {
      let r = request(app)
        .post(`/api/admin/cases/${cs.id}/report-wizard/sessions`)
        .set("Authorization", `Bearer ${token}`)
        .field("round_number", "1")
        .field("starting_point", "true")
        .field("enhance_with_claude", "false");
      for (const [k, v] of Object.entries(fields)) r = r.field(k, v);
      return r.attach("after_pdf", await report(`MARISOL ${LAST.toUpperCase()}`, [letters()]), { filename: "R1.pdf", contentType: "application/pdf" });
    };
    const ok = await make({ catch_up_until: "3" });
    expect(ok.status).toBe(201);
    const id = ok.body.session.id;
    const [[row]] = await pool.query<any>(`SELECT options_json FROM report_wizard_sessions WHERE id = ?`, [id]);
    const opts = typeof row.options_json === "string" ? JSON.parse(row.options_json) : row.options_json;
    expect(opts).toMatchObject({ starting_point: true, catch_up_until: 3 });
    const nd = await request(app).get(`/api/admin/report-wizard/sessions/${id}/notify-default`).set("Authorization", `Bearer ${token}`);
    expect(nd.body.notify_client).toBe(false);
    await pool.query(`DELETE FROM round_report_source_pdfs WHERE session_id = ?`, [id]);
    await pool.query(`DELETE FROM report_wizard_sessions WHERE id = ?`, [id]);
    // catch_up_until not above the round (or junk) is ignored.
    const plain = await make({ catch_up_until: "1" });
    expect(plain.status).toBe(201);
    const [[row2]] = await pool.query<any>(`SELECT options_json FROM report_wizard_sessions WHERE id = ?`, [plain.body.session.id]);
    const opts2 = typeof row2.options_json === "string" ? JSON.parse(row2.options_json) : row2.options_json;
    expect(opts2.catch_up_until).toBeUndefined();
    await pool.query(`UPDATE admin_sessions SET is_active = 0 WHERE user_agent = ?`, [`vitest-${RUN}-create`]);
  }, 120_000);

  it("file name R1 → Round 1 needs the enrollment Before (no blocker)", async () => {
    const buf = await report(`MARISOL ${LAST.toUpperCase()}`);
    const r = await identifyBulkReportPdf(pool, { buffer: buf, originalname: `R1_Marisol ${LAST}.pdf` });
    const c = r.candidates.find((x) => x.client_id === ids.main)!;
    expect(c.round_number).toBe(1);
    expect(c.needs_before).toBe(true);
    expect(c.prior_session_id).toBeNull();
    expect(c.blocker).toBeNull();
    expect(c.warnings.join(" ")).toMatch(/File name says Round 1/);
    expect(c.reasons).toEqual(expect.arrayContaining(["name_in_pdf", "name_in_file"]));
  });

  it("staff round override replaces the file name round (no file-name warning)", async () => {
    const buf = await report(`MARISOL ${LAST.toUpperCase()}`);
    const r = await identifyBulkReportPdf(pool, { buffer: buf, originalname: `R1_Marisol ${LAST}.pdf` }, { clientId: ids.main, roundNumber: 2 });
    const c = r.candidates[0];
    expect(c.client_id).toBe(ids.main);
    expect(c.round_number).toBe(2);
    expect(c.needs_before).toBe(false);
    expect(c.warnings.join(" ")).not.toMatch(/File name says/);
    expect(c.reasons[0]).toBe("picked_by_staff");
    // Picked by hand is never "sure" (staff confirm it themselves).
    expect(r.sure).toBe(false);
  });

  it("picking a client with no active case is reported, not silently empty", async () => {
    const buf = await report(`MARISOL ${LAST.toUpperCase()}`);
    const r = await identifyBulkReportPdf(pool, { buffer: buf, originalname: "x.pdf" }, { clientId: ids.noCase });
    expect(r.picked_client_missing).toBe(true);
    expect(r.candidates.map((x) => x.client_id)).not.toContain(ids.noCase);
  });

  it("two clients with the same full name are never a sure match", async () => {
    const buf = await report(`RENATA ${TWIN_LAST.toUpperCase()}`);
    const r = await identifyBulkReportPdf(pool, { buffer: buf, originalname: "Report.pdf" });
    expect(r.candidates.map((x) => x.client_id).sort()).toEqual([ids.twinA, ids.twinB].sort());
    expect(r.sure).toBe(false);
  });

  it("no text layer: file name alone suggests the client but is not sure", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([612, 792]);
    const buf = Buffer.from(await doc.save());
    const r = await identifyBulkReportPdf(pool, { buffer: buf, originalname: `R3_Marisol ${LAST}.pdf` });
    expect(r.candidates[0]?.client_id).toBe(ids.main);
    expect(r.candidates[0].reasons).toEqual(["name_in_file"]);
    expect(r.sure).toBe(false);
  });

  it("the same file uploaded before is flagged as a duplicate", async () => {
    const buf = await report(`MARISOL ${LAST.toUpperCase()}`, ["duplicate check"]);
    const sha = crypto.createHash("sha256").update(buf).digest("hex");
    await pool.query(
      `INSERT INTO credit_file_extractions (client_id, purpose, file_name, mime_type, file_size, storage_key, enc_iv, enc_tag, file_sha256, status)
       VALUES (?, 'progress_after', 'dup.pdf', 'application/pdf', ?, 'vitest://dup', ?, ?, ?, 'ready')`,
      [ids.main, buf.length, "0".repeat(32), "0".repeat(32), sha],
    );
    const r = await identifyBulkReportPdf(pool, { buffer: buf, originalname: "again.pdf" });
    expect(r.duplicate?.client_id).toBe(ids.main);
  });

  it("broken files never crash: cut-off PDF, PDF header + garbage, empty PDF", async () => {
    const good = await report(`MARISOL ${LAST.toUpperCase()}`);
    for (const buf of [good.subarray(0, Math.floor(good.length / 3)), Buffer.concat([Buffer.from("%PDF-1.7\n"), crypto.randomBytes(5000)]), Buffer.from("%PDF-1.4\n%%EOF")]) {
      const r = await identifyBulkReportPdf(pool, { buffer: buf, originalname: `R3_Marisol ${LAST}.pdf` });
      // Unreadable text: the file name still suggests the client, never "sure".
      expect(r.sure).toBe(false);
      expect(r.candidates[0]?.client_id).toBe(ids.main);
      expect(r.complete).toBe(true);
    }
  });

  it("the same bytes under two different names are still one file (duplicate by content, not name)", async () => {
    const buf = await report(`MARISOL ${LAST.toUpperCase()}`, ["dup by content"]);
    const a = await identifyBulkReportPdf(pool, { buffer: buf, originalname: "a.pdf" });
    const b = await identifyBulkReportPdf(pool, { buffer: Buffer.from(buf), originalname: "R9_other name.pdf" });
    expect(a.file.sha256).toBe(b.file.sha256);
  });

  it("a report for a client with no active case names that client (never a candidate)", async () => {
    const r = await identifyBulkReportPdf(pool, { buffer: await report(`OFELIA ${LAST.toUpperCase()}`), originalname: "report.pdf" });
    expect(r.candidates.map((c) => c.client_id)).not.toContain(ids.noCase);
    expect(r.inactive_matches.map((m) => m.client_id)).toContain(ids.noCase);
    expect(r.possibly_incomplete).toBeNull();
  });

  it("client imported at Round 5, nothing published: Before_ file is Round 1's Before, R1 needs it, R2 waits", async () => {
    const buf = await report(`EVANGELINA ${IMP_LAST.toUpperCase()}`);
    const before = await identifyBulkReportPdf(pool, { buffer: buf, originalname: `Before_Evangelina ${IMP_LAST}_Ultra 4K 3B Report.pdf` });
    const b = before.candidates.find((c) => c.client_id === ids.imported)!;
    expect(before.file.is_before).toBe(true);
    expect(b.round_number).toBe(1);
    expect(b.needs_before).toBe(true);
    expect(b.blocker).toBeNull();
    expect(b.warnings.join(" ")).not.toMatch(/File name says/);
    const r1 = await identifyBulkReportPdf(pool, { buffer: buf, originalname: `R1_Evangelina ${IMP_LAST}.pdf` });
    expect(r1.candidates.find((c) => c.client_id === ids.imported)).toMatchObject({ round_number: 1, needs_before: true, blocker: null });
    const r2 = await identifyBulkReportPdf(pool, { buffer: buf, originalname: `R2_Evangelina ${IMP_LAST}.pdf` });
    expect(r2.candidates.find((c) => c.client_id === ids.imported)).toMatchObject({ round_number: 2, blocker_code: "not_yet" });
  });

  it("nobody matches → no candidates, not sure", async () => {
    const buf = await report(`QXWZ ${letters().toUpperCase()}`);
    const r = await identifyBulkReportPdf(pool, { buffer: buf, originalname: "unknown.pdf" });
    expect(r.candidates.filter((c) => [ids.main, ids.twinA, ids.twinB].includes(c.client_id))).toHaveLength(0);
    expect(r.sure).toBe(false);
  });
});
