/**
 * Partner link sync (Dec 11, 2026): a partner saved only in clients.referrer_id never received round
 * reports (emails/resends read client_referrers). ensureClientReferrerLink adds the missing link.
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "mysql2/promise";
import { ensureClientReferrerLink } from "./index";
import { cleanupIntegrationTestClients, createIntegrationTestPool } from "./testDbCleanup";

const RUN = `vrl${Date.now()}`;
let pool: Pool;
let clientId = 0;
const refs: number[] = [];

async function referrer(n: number) {
  const [r] = await pool.query<any>(
    `INSERT INTO referrers (category, first_name, last_name, email, status) VALUES ('realtor_broker', 'Ref', ?, ?, 'active')`,
    [`${RUN}${n}`, `${RUN}-${n}@example.test`],
  );
  refs.push(Number(r.insertId));
  return Number(r.insertId);
}
const links = async () =>
  (await pool.query<any[]>(`SELECT referrer_id, role, sort_order, notify_on_round FROM client_referrers WHERE client_id = ? ORDER BY sort_order`, [clientId]))[0];

beforeAll(async () => {
  pool = createIntegrationTestPool();
  const [c] = await pool.query<any>(
    `INSERT INTO clients (first_name, last_name, email, status, pipeline_stage) VALUES ('Link', ?, ?, 'active', 'round_1')`,
    [RUN, `${RUN}@example.test`],
  );
  clientId = Number(c.insertId);
}, 60_000);

afterAll(async () => {
  await pool.query(`DELETE FROM client_referrers WHERE client_id = ?`, [clientId]);
  await cleanupIntegrationTestClients(pool, { runId: RUN, clientIds: [clientId] });
  if (refs.length) await pool.query(`DELETE FROM referrers WHERE id IN (?)`, [refs]);
  await pool.end();
}, 60_000);

describe("ensureClientReferrerLink", () => {
  it("adds the missing link as primary with notify on; repeat calls are a no-op", async () => {
    const a = await referrer(1);
    await ensureClientReferrerLink(pool, clientId, a);
    await ensureClientReferrerLink(pool, clientId, a);
    expect(await links()).toEqual([{ referrer_id: a, role: "primary", sort_order: 0, notify_on_round: 1 }]);
  });

  it("a second partner is appended (never reorders or removes existing links)", async () => {
    const b = await referrer(2);
    await ensureClientReferrerLink(pool, clientId, b);
    const l = await links();
    expect(l.map((x: any) => [x.role, x.sort_order])).toEqual([["primary", 0], ["secondary", 1]]);
  });

  it("stops at 3 partners and ignores empty ids", async () => {
    await ensureClientReferrerLink(pool, clientId, await referrer(3));
    await ensureClientReferrerLink(pool, clientId, await referrer(4));
    await ensureClientReferrerLink(pool, clientId, null);
    await ensureClientReferrerLink(pool, clientId, 0);
    expect(await links()).toHaveLength(3);
  });
});
