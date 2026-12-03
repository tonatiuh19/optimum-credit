/** CRC blocked + 35-day stalled badges, against the real tables (own fixture client only). */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "mysql2/promise";
import request from "supertest";
import { loadClientBlockStatus, CLIENT_STALLED_AFTER_DAYS, createServer, createSession } from "./index";
import { cleanupIntegrationTestClients, createIntegrationTestPool } from "./testDbCleanup";

const RUN = `vcb${Date.now()}`;
let pool: Pool;
let blocked = 0;
let fresh = 0;

async function client(status: string, last: string) {
  const [c] = await pool.query<any>(
    `INSERT INTO clients (first_name, last_name, email, status, pipeline_stage) VALUES ('Block', ?, ?, ?, 'round_2')`,
    [RUN, `${RUN}-${last}@example.test`, status],
  );
  return Number(c.insertId);
}

beforeAll(async () => {
  pool = createIntegrationTestPool();
  blocked = await client("active", "old");
  fresh = await client("active", "new");
  await pool.query(
    `INSERT INTO client_round_reports (client_id, round_number, created_at) VALUES (?, 1, NOW() - INTERVAL 50 DAY), (?, 1, NOW() - INTERVAL 3 DAY)`,
    [blocked, fresh],
  );
  await pool.query(
    `INSERT INTO client_crc_blocks (client_id, reason, source, note) VALUES (?, 'invalid_login', 'import', NULL), (?, 'billing_lapsed', 'manual', 'card expired')`,
    [blocked, blocked],
  );
  await pool.query(`INSERT INTO client_crc_blocks (client_id, reason, fixed_at) VALUES (?, 'monitoring_error', NOW())`, [fresh]);
}, 60_000);

afterAll(async () => {
  await pool.query(`DELETE FROM client_round_reports WHERE client_id IN (?, ?)`, [blocked, fresh]);
  await cleanupIntegrationTestClients(pool, { runId: RUN, clientIds: [blocked, fresh] });
  await pool.end();
}, 60_000);

describe("loadClientBlockStatus", () => {
  it("returns active CRC blocks and days stalled (last round 35+ days ago)", async () => {
    const s = (await loadClientBlockStatus([blocked])).get(blocked)!;
    expect(s.crc_blocks.map((b) => b.reason).sort()).toEqual(["billing_lapsed", "invalid_login"]);
    expect(s.crc_blocks.find((b) => b.reason === "billing_lapsed")).toMatchObject({ source: "manual", note: "card expired" });
    expect(s.stalled_days).toBeGreaterThanOrEqual(CLIENT_STALLED_AFTER_DAYS);
  });

  it("fixed blocks and a recent round show nothing", async () => {
    expect((await loadClientBlockStatus([fresh])).get(fresh)).toEqual({ crc_blocks: [], stalled_days: null });
  });

  it("cancelled clients are never stalled; empty input is a no-op", async () => {
    await pool.query(`UPDATE clients SET status = 'cancelled' WHERE id = ?`, [blocked]);
    expect((await loadClientBlockStatus([blocked])).get(blocked)!.stalled_days).toBeNull();
    expect((await loadClientBlockStatus([])).size).toBe(0);
  });
});

describe("Blocked tab API: filter, counts, mark fixed", () => {
  const CESAR = 90001;
  let app: ReturnType<typeof createServer>;
  let token = "";
  let target = 0;
  const ids = (r: any) => (r.body.clients || []).map((c: any) => Number(c.id));

  beforeAll(async () => {
    app = createServer();
    const [[a]] = await pool.query<any>(`SELECT email FROM admins WHERE id = ?`, [CESAR]);
    token = await createSession("admin", CESAR, String(a.email), "127.0.0.1", `vitest-${RUN}`);
    target = await client("active", "tab");
    await pool.query(`INSERT INTO client_crc_blocks (client_id, reason) VALUES (?, 'missing_documents')`, [target]);
  }, 60_000);

  const list = (blocked: string) =>
    request(app).get("/api/admin/clients").query({ blocked, search: RUN, limit: 100 }).set("Authorization", `Bearer ${token}`);

  it("filters by any / one reason / crc, and ignores unknown values", async () => {
    expect(ids(await list("any"))).toContain(target);
    expect(ids(await list("missing_documents"))).toContain(target);
    expect(ids(await list("invalid_login"))).not.toContain(target);
    expect(ids(await list("crc"))).toContain(target);
    expect(ids(await list("bogus"))).toContain(target); // unknown value = no filter
  });

  it("counts include the open block", async () => {
    const r = await request(app).get("/api/admin/clients/blocked-counts").set("Authorization", `Bearer ${token}`);
    expect(r.status).toBe(200);
    expect(r.body.reasons.missing_documents).toBeGreaterThanOrEqual(1);
    expect(r.body.total).toBeGreaterThanOrEqual(r.body.crc > 0 ? 1 : 0);
  });

  it("mark fixed: note required, wrong client 404, then fixed once and kept as history", async () => {
    const [[b]] = await pool.query<any>(`SELECT id FROM client_crc_blocks WHERE client_id = ? AND reason = 'missing_documents'`, [target]);
    const fix = (cid: number, note: string) =>
      request(app).post(`/api/admin/clients/${cid}/crc-blocks/${b.id}/fix`).set("Authorization", `Bearer ${token}`).send({ note });
    expect((await fix(target, " ")).body.code).toBe("note_required");
    expect((await fix(blocked, "Docs received")).status).toBe(404);
    const ok = await fix(target, "ID and SSN card received");
    expect(ok.status).toBe(200);
    expect(ok.body.block_status.crc_blocks).toEqual([]);
    expect((await fix(target, "again")).status).toBe(404);
    const [[row]] = await pool.query<any>(`SELECT fixed_at, fixed_by_admin_id, fixed_note FROM client_crc_blocks WHERE id = ?`, [b.id]);
    expect(row).toMatchObject({ fixed_by_admin_id: CESAR, fixed_note: "ID and SSN card received" });
    expect(row.fixed_at).not.toBeNull();
    expect(ids(await list("crc"))).not.toContain(target);
    await pool.query(`DELETE FROM audit_logs WHERE action = 'client.crc_block_fixed' AND entity_id = ?`, [target]);
    await cleanupIntegrationTestClients(pool, { runId: RUN, clientIds: [target] });
  });
});
