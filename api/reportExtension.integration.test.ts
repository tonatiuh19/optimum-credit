/** Chrome extension tokens: connect, scoped use on report routes only, revoke. Own fixture client only. */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "mysql2/promise";
import request from "supertest";
import { PDFDocument } from "pdf-lib";
import { createServer, createSession } from "./index";
import { cleanupIntegrationTestClients, createIntegrationTestPool } from "./testDbCleanup";

const RUN = `vrx${Date.now()}`;
let pool: Pool;
let app: ReturnType<typeof createServer>;
let session = "";
let adminId = 0;
let clientId = 0;
let caseId = 0;
let extToken = "";
let tokenId = 0;

beforeAll(async () => {
  pool = createIntegrationTestPool();
  app = createServer();
  // Own staff fixture: the "max 5 tokens" rule revokes older tokens, so never use a real admin.
  const email = `${RUN}@example.test`;
  const [ins] = await pool.query<any>(
    `INSERT INTO admins (email, first_name, last_name, role, status, preferred_language) VALUES (?, 'Ext', 'Vitest', 'admin', 'active', 'en')`,
    [email],
  );
  adminId = Number(ins.insertId);
  session = await createSession("admin", adminId, email, "127.0.0.1", `vitest-${RUN}`);
  const [c] = await pool.query<any>(
    `INSERT INTO clients (first_name, last_name, email, status, pipeline_stage) VALUES ('Extensiontest', ?, ?, 'active', 'round_2')`,
    [RUN, `${RUN}-client@example.test`],
  );
  clientId = Number(c.insertId);
  const [cs] = await pool.query<any>(`INSERT INTO credit_repair_cases (client_id, case_number, status, pipeline_stage) VALUES (?, ?, 'active', 'round_2')`, [clientId, `C-${RUN}`]);
  caseId = Number(cs.insertId);
}, 60_000);

afterAll(async () => {
  await pool.query(`DELETE FROM admin_report_extension_tokens WHERE admin_id = ?`, [adminId]);
  await pool.query(`DELETE FROM report_wizard_staged_pdfs WHERE case_id = ?`, [caseId]);
  await pool.query(`DELETE FROM credit_repair_cases WHERE client_id = ?`, [clientId]);
  await cleanupIntegrationTestClients(pool, { runId: RUN, clientIds: [clientId] });
  if (adminId) {
    await pool.query(`DELETE FROM admin_sessions WHERE admin_id = ?`, [adminId]).catch(() => undefined);
    await pool.query(`DELETE FROM admins WHERE id = ?`, [adminId]);
  }
  await pool.end();
}, 60_000);

describe("report extension tokens", () => {
  it("connect returns a raw token once; only its hash is stored", async () => {
    const r = await request(app).post("/api/admin/report-extension/tokens").set("Authorization", `Bearer ${session}`).send({ label: `${RUN} Chrome` });
    expect(r.status).toBe(201);
    extToken = r.body.token;
    tokenId = r.body.id;
    expect(extToken).toMatch(/^ofgx_/);
    const [[row]] = await pool.query<any>(`SELECT token_hash FROM admin_report_extension_tokens WHERE id = ?`, [tokenId]);
    expect(row.token_hash).toHaveLength(64);
    expect(row.token_hash).not.toContain(extToken);
  });

  it("works on the report upload routes", async () => {
    const me = await request(app).get("/api/admin/report-extension/me").set("Authorization", `Bearer ${extToken}`);
    expect(me.status).toBe(200);
    expect(me.body.email).toBeTruthy();
    const search = await request(app).get("/api/admin/report-wizard/bulk/clients").query({ search: RUN }).set("Authorization", `Bearer ${extToken}`);
    expect(search.status).toBe(200);
    expect(search.body.clients.map((c: any) => c.id)).toContain(clientId);
  });

  it("can stage a Before PDF (Round 1 pair) but not with a non-PDF", async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    const buf = Buffer.from(await doc.save());
    const ok = await request(app)
      .post(`/api/admin/cases/${caseId}/report-wizard/stage-pdf`)
      .set("Authorization", `Bearer ${extToken}`)
      .attach("pdf", buf, { filename: "enrollment.pdf", contentType: "application/pdf" });
    expect(ok.status).toBe(201);
    expect(ok.body.staged_id).toBeGreaterThan(0);
    const bad = await request(app)
      .post(`/api/admin/cases/${caseId}/report-wizard/stage-pdf`)
      .set("Authorization", `Bearer ${extToken}`)
      .attach("pdf", Buffer.from("not a pdf"), { filename: "x.pdf", contentType: "application/pdf" });
    expect(bad.status).toBe(400);
  });

  it("an account switched to underwriter cannot use an old token", async () => {
    await pool.query(`UPDATE admins SET role = 'underwriter' WHERE id = ?`, [adminId]);
    const r = await request(app).get("/api/admin/report-extension/me").set("Authorization", `Bearer ${extToken}`);
    expect(r.status).toBe(403);
    expect(r.body.code).toBe("underwriter_scope");
    await pool.query(`UPDATE admins SET role = 'admin' WHERE id = ?`, [adminId]);
  });

  it("an inactive account cannot use its token", async () => {
    await pool.query(`UPDATE admins SET status = 'inactive' WHERE id = ?`, [adminId]);
    const r = await request(app).get("/api/admin/report-extension/me").set("Authorization", `Bearer ${extToken}`);
    expect(r.status).toBe(401);
    await pool.query(`UPDATE admins SET status = 'active' WHERE id = ?`, [adminId]);
  });

  it("garbage and look-alike tokens are rejected", async () => {
    for (const bad of ["ofgx_nope", `${extToken}x`, extToken.replace("ofgx_", "")]) {
      const r = await request(app).get("/api/admin/report-extension/me").set("Authorization", `Bearer ${bad}`);
      expect(r.status).toBe(401);
    }
  });

  it("is rejected everywhere else (never a full admin session)", async () => {
    for (const path of ["/api/admin/clients", "/api/admin/report-extension/tokens"]) {
      const r = await request(app).get(path).set("Authorization", `Bearer ${extToken}`);
      expect(r.status).toBe(401);
    }
  });

  it("lists, then revokes; a revoked token stops working", async () => {
    const list = await request(app).get("/api/admin/report-extension/tokens").set("Authorization", `Bearer ${session}`);
    expect(list.body.tokens.map((t: any) => t.id)).toContain(tokenId);
    const del = await request(app).delete(`/api/admin/report-extension/tokens/${tokenId}`).set("Authorization", `Bearer ${session}`);
    expect(del.status).toBe(200);
    const me = await request(app).get("/api/admin/report-extension/me").set("Authorization", `Bearer ${extToken}`);
    expect(me.status).toBe(401);
    expect(me.body.code).toBe("extension_token_invalid");
  });

  it("keeps at most 5 active tokens per staff member", async () => {
    for (let i = 0; i < 6; i++) {
      await request(app).post("/api/admin/report-extension/tokens").set("Authorization", `Bearer ${session}`).send({ label: `${RUN} #${i}` });
    }
    const [[n]] = await pool.query<any>(
      `SELECT COUNT(*) AS n FROM admin_report_extension_tokens WHERE admin_id = ? AND revoked_at IS NULL AND expires_at > NOW()`,
      [adminId],
    );
    expect(Number(n.n)).toBeLessThanOrEqual(5);
  });
});
