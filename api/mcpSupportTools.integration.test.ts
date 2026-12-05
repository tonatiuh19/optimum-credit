/** MCP: support tickets, info requests, labels, onboarding tasks — against the real tables, own fixtures only. */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool, RowDataPacket } from "mysql2/promise";
import { executeAdminAiTool, ADMIN_AI_SEND_TOOLS, ADMIN_AI_WRITE_TOOLS } from "./index";
import { cleanupIntegrationTestClients, createIntegrationTestPool } from "./testDbCleanup";

const RUN = `vms${Date.now()}`;
const CESAR = 90001;
const OK = { confirm: true, confirm_phrase: "CONFIRM" };
const run = (name: string, args: Record<string, unknown>) => executeAdminAiTool(name, args, { adminId: CESAR }) as Promise<any>;
let pool: Pool;
let clientId = 0;
let ticketId = 0;

beforeAll(async () => {
  pool = createIntegrationTestPool();
  const [c] = await pool.query<any>(
    `INSERT INTO clients (first_name, last_name, email, status, pipeline_stage) VALUES ('Support', ?, ?, 'active', 'round_2')`,
    [RUN, `${RUN}@example.test`],
  );
  clientId = Number(c.insertId);
  await pool.query(`INSERT INTO credit_repair_cases (client_id, pipeline_stage, status) VALUES (?, 'round_2', 'active')`, [clientId]);
  const [t] = await pool.query<any>(
    `INSERT INTO support_tickets (client_id, subject, body, category, priority, status) VALUES (?, ?, 'My report is late', 'process', 'normal', 'open')`,
    [clientId, `Help ${RUN}`],
  );
  ticketId = Number(t.insertId);
}, 60_000);

afterAll(async () => {
  await pool.query(`DELETE FROM support_ticket_replies WHERE ticket_id = ?`, [ticketId]);
  await pool.query(`DELETE FROM support_tickets WHERE id = ?`, [ticketId]);
  await pool.query(`DELETE FROM client_info_requests WHERE client_id = ?`, [clientId]);
  await pool.query(`DELETE FROM client_labels WHERE client_id = ?`, [clientId]);
  await pool.query(`DELETE FROM credit_repair_cases WHERE client_id = ?`, [clientId]);
  await cleanupIntegrationTestClients(pool, { runId: RUN, clientIds: [clientId] });
  await pool.end();
}, 60_000);

describe("classification", () => {
  it("client-facing writes ask before running; internal ones are confirm-gated", () => {
    for (const n of ["reply_support_ticket", "create_info_request", "review_info_request"]) expect(ADMIN_AI_SEND_TOOLS.has(n), n).toBe(true);
    for (const n of ["set_support_ticket_status", "set_client_labels"]) expect(ADMIN_AI_WRITE_TOOLS.has(n), n).toBe(true);
  });
});

describe("support tickets", () => {
  it("lists open tickets by default and filters by client; reads the full thread", async () => {
    const list = await run("list_support_tickets", { client_id: clientId });
    expect(list.data.tickets.map((t: any) => t.ticket_id)).toEqual([ticketId]);
    expect((await run("list_support_tickets", { client_id: clientId, status: "closed" })).data.count).toBe(0);
    expect((await run("get_support_ticket", { ticket_id: ticketId })).data).toMatchObject({ subject: `Help ${RUN}`, replies: [] });
    expect((await run("get_support_ticket", { ticket_id: 999999999 })).error).toBe("not_found");
  });

  it("reply: dry-run writes nothing, CONFIRM posts and moves to in_progress; internal notes flagged", async () => {
    const dry = await run("reply_support_ticket", { ticket_id: ticketId, body: "We are on it" });
    expect(dry).toMatchObject({ dry_run: true, preview: { visible_to_client: true } });
    expect((await run("get_support_ticket", { ticket_id: ticketId })).data.replies).toEqual([]);
    expect(await run("reply_support_ticket", { ticket_id: ticketId, body: "We are on it", ...OK })).toMatchObject({ ok: true, data: { sent: true } });
    await run("reply_support_ticket", { ticket_id: ticketId, body: "staff only", internal_note: true, ...OK });
    const t = await run("get_support_ticket", { ticket_id: ticketId });
    expect(t.data.status).toBe("in_progress");
    expect(t.data.replies.map((r: any) => [r.body, r.internal_note])).toEqual([["We are on it", false], ["staff only", true]]);
    expect((await run("reply_support_ticket", { ticket_id: ticketId, body: "  ", ...OK })).error).toBe("invalid_args");
  });

  it("status: validates, dry-runs, then resolves", async () => {
    expect((await run("set_support_ticket_status", { ticket_id: ticketId, status: "done", ...OK })).error).toBe("invalid_args");
    expect(await run("set_support_ticket_status", { ticket_id: ticketId, status: "resolved" })).toMatchObject({ dry_run: true });
    await run("set_support_ticket_status", { ticket_id: ticketId, status: "resolved", ...OK });
    const [[t]] = await pool.query<RowDataPacket[]>(`SELECT status, resolved_at FROM support_tickets WHERE id = ?`, [ticketId]);
    expect(t.status).toBe("resolved");
    expect(t.resolved_at).not.toBeNull();
  });
});

describe("info requests", () => {
  it("create from a preset (dry-run first), list it, refuse an invalid preset", async () => {
    expect((await run("create_info_request", { client_id: clientId, preset_key: "bogus" })).error).toBe("invalid_args");
    const dry = await run("create_info_request", { client_id: clientId, preset_key: "smart_credit" });
    expect(dry).toMatchObject({ dry_run: true, preview: { title: "Smart Credit access needed" } });
    expect((await run("list_info_requests", { client_id: clientId })).data.count).toBe(0);
    const made = await run("create_info_request", { client_id: clientId, preset_key: "smart_credit", ...OK });
    expect(made).toMatchObject({ ok: true, data: { created: true } });
    const list = await run("list_info_requests", { client_id: clientId });
    expect(list.data.requests[0]).toMatchObject({ type: "smart_credit", status: "open" });
  });

  it("review: refused while still open; approve once submitted; reject needs a reason", async () => {
    const id = (await run("list_info_requests", { client_id: clientId })).data.requests[0].request_id;
    expect(await run("review_info_request", { request_id: id, decision: "approved", ...OK })).toMatchObject({ ok: false });
    await pool.query(`UPDATE client_info_requests SET status = 'submitted', submitted_at = NOW() WHERE id = ?`, [id]);
    expect(await run("review_info_request", { request_id: id, decision: "rejected", ...OK })).toMatchObject({ ok: false });
    expect(await run("review_info_request", { request_id: id, decision: "approved", ...OK })).toMatchObject({ ok: true, data: { reviewed: true } });
    expect((await run("list_info_requests", { client_id: clientId, status: "approved" })).data.count).toBe(1);
  });
});

describe("labels + onboarding tasks", () => {
  it("lists the catalog, adds/removes by slug, rejects unknown slugs", async () => {
    const catalog = await run("list_labels", {});
    const slug = catalog.data.labels[0].slug;
    expect((await run("set_client_labels", { client_id: clientId, add: ["no-such-label"], ...OK })).error).toBe("invalid_args");
    expect(await run("set_client_labels", { client_id: clientId, add: [slug] })).toMatchObject({ dry_run: true });
    expect((await run("set_client_labels", { client_id: clientId, add: [slug], ...OK })).data.labels).toContain(slug);
    expect((await run("set_client_labels", { client_id: clientId, remove: [slug], ...OK })).data.labels).not.toContain(slug);
  });

  it("onboarding checklist for the active case; no case → not_found", async () => {
    const r = await run("list_client_onboarding_tasks", { client_id: clientId });
    expect(r.ok).toBe(true);
    expect(r.data.total).toBeGreaterThan(0);
    expect(r.data.tasks.every((t: any) => t.status === "pending")).toBe(true);
    expect((await run("list_client_onboarding_tasks", { client_id: 999999999 })).error).toBe("not_found");
  });
});
