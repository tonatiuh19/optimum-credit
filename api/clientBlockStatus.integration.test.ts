/** CRC blocked + 35-day stalled badges, against the real tables (own fixture client only). */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "mysql2/promise";
import request from "supertest";
import { loadClientBlockStatus, CLIENT_STALLED_AFTER_DAYS, createServer, createSession, executeAdminAiTool } from "./index";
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

describe("MCP: list_blocked_clients / set_client_block / mark_client_block_fixed", () => {
  const CESAR = 90001;
  const OK = { confirm: true, confirm_phrase: "CONFIRM" };
  const run = (name: string, args: Record<string, unknown>) => executeAdminAiTool(name, args, { adminId: CESAR }) as Promise<any>;
  let a = 0;
  let b = 0;

  beforeAll(async () => {
    a = await client("active", "mcpa");
    b = await client("active", "mcpb");
  }, 60_000);
  afterAll(async () => {
    await pool.query(`DELETE FROM audit_logs WHERE action IN ('client.crc_block_set','client.crc_block_fixed') AND entity_id IN (?, ?)`, [a, b]);
    await cleanupIntegrationTestClients(pool, { runId: RUN, clientIds: [a, b] });
  }, 60_000);

  it("set: dry-run writes nothing, CONFIRM blocks, repeat is unchanged", async () => {
    const dry = await run("set_client_block", { client_id: a, reason: "invalid_login" });
    expect(dry).toMatchObject({ ok: true, dry_run: true });
    expect((await loadClientBlockStatus([a])).get(a)!.crc_blocks).toEqual([]);
    expect(await run("set_client_block", { client_id: a, reason: "invalid_login", note: "CRC login rejected", ...OK })).toMatchObject({ ok: true, data: { blocked: true } });
    expect(await run("set_client_block", { client_id: a, reason: "invalid_login", ...OK })).toMatchObject({ data: { unchanged: true } });
    expect((await run("set_client_block", { client_id: a, reason: "nope", ...OK })).error).toBe("invalid_args");
    await run("set_client_block", { client_id: b, reason: "billing_lapsed", ...OK });
  });

  it("list returns every match for the filter, with blocks and counts", async () => {
    const all = await run("list_blocked_clients", { blocked: "crc", q: RUN });
    const ids = all.data.clients.map((c: any) => c.client_id);
    expect(ids).toEqual(expect.arrayContaining([a, b]));
    expect(all.data.truncated).toBe(false);
    const one = await run("list_blocked_clients", { blocked: "invalid_login", q: RUN });
    expect(one.data.clients.map((c: any) => c.client_id)).toEqual([a]);
    expect(one.data.clients[0].blocks[0]).toMatchObject({ reason: "invalid_login", note: "CRC login rejected" });
    expect(all.data.counts.reasons.billing_lapsed).toBeGreaterThanOrEqual(1);
    expect((await run("list_blocked_clients", { blocked: "bogus" })).error).toBe("invalid_args");
  });

  it("fix: note required, dry-run, fix by client_id + reason, then re-block reopens it", async () => {
    expect((await run("mark_client_block_fixed", { client_id: a, reason: "invalid_login", note: "x", ...OK })).error).toBe("invalid_args");
    expect(await run("mark_client_block_fixed", { client_id: a, reason: "invalid_login", note: "New login updated" })).toMatchObject({ dry_run: true });
    expect(await run("mark_client_block_fixed", { client_id: a, reason: "invalid_login", note: "New login updated", ...OK })).toMatchObject({ ok: true, data: { fixed: true } });
    expect((await run("mark_client_block_fixed", { client_id: a, reason: "invalid_login", note: "again", ...OK })).error).toBe("not_found");
    await run("set_client_block", { client_id: a, reason: "invalid_login", ...OK });
    expect((await loadClientBlockStatus([a])).get(a)!.crc_blocks.map((x) => x.reason)).toEqual(["invalid_login"]);
  });

  it("affiliates are refused", async () => {
    const [[aff]] = await pool.query<any>(`SELECT id FROM admins WHERE role = 'affiliate' AND status = 'active' LIMIT 1`);
    if (!aff) return;
    const r: any = await executeAdminAiTool("list_blocked_clients", {}, { adminId: Number(aff.id) });
    expect(r).toMatchObject({ ok: false, error: "forbidden" });
  });
});

describe("Block in CRC from the client panel (POST /api/admin/clients/:id/crc-blocks)", () => {
  const CESAR = 90001;
  let app: ReturnType<typeof createServer>;
  let token = "";
  let target = 0;
  beforeAll(async () => {
    app = createServer();
    const [[a]] = await pool.query<any>(`SELECT email FROM admins WHERE id = ?`, [CESAR]);
    token = await createSession("admin", CESAR, String(a.email), "127.0.0.1", `vitest-${RUN}-set`);
    target = await client("active", "set");
  }, 60_000);
  afterAll(async () => {
    await pool.query(`DELETE FROM audit_logs WHERE action IN ('client.crc_block_set','client.crc_block_fixed') AND entity_id = ?`, [target]);
    await cleanupIntegrationTestClients(pool, { runId: RUN, clientIds: [target] });
  }, 60_000);
  const block = (body: Record<string, unknown>, cid = target) =>
    request(app).post(`/api/admin/clients/${cid}/crc-blocks`).set("Authorization", `Bearer ${token}`).send(body);

  it("blocks with a reason, refuses duplicates and bad reasons, reopens after a fix", async () => {
    expect((await block({ reason: "nope" })).body.code).toBe("invalid_reason");
    expect((await block({ reason: "invalid_login" }, 999999999)).status).toBe(404);
    const ok = await block({ reason: "invalid_login", note: "Login rejected" });
    expect(ok.status).toBe(200);
    expect(ok.body.block_status.crc_blocks).toEqual([expect.objectContaining({ reason: "invalid_login", source: "manual", note: "Login rejected" })]);
    expect((await block({ reason: "invalid_login" })).body.code).toBe("already_blocked");
    const id = ok.body.block_status.crc_blocks[0].id;
    await request(app).post(`/api/admin/clients/${target}/crc-blocks/${id}/fix`).set("Authorization", `Bearer ${token}`).send({ note: "New login received" });
    const again = await block({ reason: "invalid_login" });
    expect(again.status).toBe(200);
    expect(again.body.block_status.crc_blocks).toHaveLength(1);
  });
});
