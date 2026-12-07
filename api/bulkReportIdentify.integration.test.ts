/**
 * Bulk report upload / Chrome extension — identifyBulkReportPdf against the real tables with
 * generated PDFs and own fixture clients only (read-only endpoint: nothing else is written).
 */
import "dotenv/config";
import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "mysql2/promise";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { identifyBulkReportPdf } from "./index";
import { cleanupIntegrationTestClients, createIntegrationTestPool } from "./testDbCleanup";

const RUN = `vbr${Date.now()}`;
// Names must be letters only (digits are stripped from name tokens).
const letters = () => Array.from(crypto.randomBytes(9), (b) => String.fromCharCode(97 + (b % 26))).join("");
const LAST = `Zq${letters()}`;
const TWIN_LAST = `Zt${letters()}`;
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
}, 60_000);

afterAll(async () => {
  const all = Object.values(ids);
  await pool.query(`DELETE FROM credit_file_extractions WHERE client_id IN (?)`, [all]);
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

  it("nobody matches → no candidates, not sure", async () => {
    const buf = await report(`QXWZ ${letters().toUpperCase()}`);
    const r = await identifyBulkReportPdf(pool, { buffer: buf, originalname: "unknown.pdf" });
    expect(r.candidates.filter((c) => [ids.main, ids.twinA, ids.twinB].includes(c.client_id))).toHaveLength(0);
    expect(r.sure).toBe(false);
  });
});
