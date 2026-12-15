/**
 * Booking calendars + standalone event pages (Dec 15, 2026): the 8 ATLAS tools
 * Cesar asked for, the public page payload, and booking a slot end to end
 * (double-booking refused). Uses its own test event + calendar, cleaned up after.
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import type { Pool, RowDataPacket } from "mysql2/promise";
import { ADMIN_AI_TOOLS, ADMIN_AI_WRITE_TOOLS, adminAiInputSchemaToZod, createServer, executeAdminAiTool } from "./index";
import { createIntegrationTestPool } from "./testDbCleanup";

const CESAR = 90001;
const RUN = `bk${Date.now()}`;
const OK = { confirm: true, confirm_phrase: "CONFIRM" };
const ALL_WEEK = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start_time: "00:00", end_time: "23:30" }));

let pool: Pool;
let app: ReturnType<typeof createServer>;
let companyId = 0;
let calendarId = 0;
let slug = "";

const run = (name: string, args: Record<string, unknown>, readOnly = false) =>
  executeAdminAiTool(name, args, { adminId: CESAR, readOnly }) as Promise<any>;

beforeAll(() => {
  pool = createIntegrationTestPool();
  app = createServer();
});

afterAll(async () => {
  if (calendarId) {
    await pool.query(`DELETE FROM audit_logs WHERE entity_type IN ('booking_calendar','booking_appointment') AND entity_id IN (?, ?)`, [calendarId, calendarId]);
    await pool.query(
      `DELETE FROM audit_logs WHERE entity_type = 'booking_appointment' AND entity_id IN (SELECT id FROM booking_appointments WHERE calendar_id = ?)`,
      [calendarId],
    );
  }
  if (companyId) {
    await pool.query(`DELETE FROM audit_logs WHERE entity_type = 'event_company' AND entity_id = ?`, [companyId]);
    await pool.query(`DELETE FROM event_companies WHERE id = ?`, [companyId]);
  }
  if (calendarId) await pool.query(`DELETE FROM booking_calendars WHERE id = ?`, [calendarId]);
  await pool.end();
}, 60_000);

describe("booking calendars + standalone event pages", () => {
  it("registry: the 8 tools exist, writes are confirm-gated, schemas accept hours lists", () => {
    const names = new Set(ADMIN_AI_TOOLS.map((t) => t.name));
    const writes = ["create_event", "update_event", "set_event_standalone", "create_booking_calendar", "update_booking_calendar", "attach_calendar_to_event"];
    for (const n of [...writes, "list_booking_calendars", "list_appointments"]) expect(names.has(n), n).toBe(true);
    for (const n of writes) {
      expect(ADMIN_AI_WRITE_TOOLS.has(n), n).toBe(true);
      expect(JSON.stringify(ADMIN_AI_TOOLS.find((t) => t.name === n)!.input_schema), n).toContain("confirm_phrase");
    }
    expect(ADMIN_AI_WRITE_TOOLS.has("list_booking_calendars")).toBe(false);
    expect(ADMIN_AI_WRITE_TOOLS.has("list_appointments")).toBe(false);
    const schema = adminAiInputSchemaToZod(ADMIN_AI_TOOLS.find((t) => t.name === "create_booking_calendar")!.input_schema as Record<string, unknown>);
    expect(schema.safeParse({ name: "X", hours: [{ weekday: "1", start_time: "10:00", end_time: "12:00" }], duration_minutes: "30" }).success).toBe(true);
  });

  it("create_booking_calendar: dry-run first, read-only token refused, bad hours rejected, then created", async () => {
    const bad = await run("create_booking_calendar", { name: `Vitest ${RUN}`, hours: [{ weekday: 1, start_time: "12:00", end_time: "10:00" }] });
    expect(bad).toMatchObject({ ok: false, error: "invalid_args" });

    const args = { name: `Vitest ${RUN}`, title_en: "Free call", title_es: "Llamada gratis", duration_minutes: 30, min_notice_hours: 0, max_days_ahead: 3, hours: ALL_WEEK };
    const dry = await run("create_booking_calendar", args);
    expect(dry).toMatchObject({ ok: true, dry_run: true });
    const [none] = await pool.query<RowDataPacket[]>(`SELECT id FROM booking_calendars WHERE name = ?`, [`Vitest ${RUN}`]);
    expect(none.length).toBe(0);

    expect((await run("create_booking_calendar", { ...args, ...OK }, true)).ok).toBe(false);

    const done = await run("create_booking_calendar", { ...args, ...OK });
    expect(done.ok).toBe(true);
    calendarId = done.data.calendar.id;
    expect(done.data.calendar).toMatchObject({ duration_minutes: 30, is_active: true, host_admin_id: null });
    expect(done.data.calendar.hours).toHaveLength(7);

    const upd = await run("update_booking_calendar", { calendar_id: calendarId, buffer_minutes: 10, ...OK });
    expect(upd.data.calendar.buffer_minutes).toBe(10);
    expect(upd.data.calendar.hours).toHaveLength(7); // hours untouched when not passed

    const list = await run("list_booking_calendars", {});
    expect(list.data.calendars.find((c: any) => c.calendar_id === calendarId)).toMatchObject({ call_minutes: 30, gap_minutes: 10 });
  });

  it("create_event with a first date, standalone + attached calendar; page shows alone with the calendar", async () => {
    slug = `vt-${RUN}`;
    const args = { name: `Vitest Booking ${RUN}`, slug, standalone: true, booking_calendar_id: calendarId, starts_at: "2027-01-20 18:00", location: "Zoom" };
    const dry = await run("create_event", args);
    expect(dry).toMatchObject({ ok: true, dry_run: true, preview: { page: `https://www.ofgllc.com/e/${slug}`, booking_calendar: `Vitest ${RUN}` } });

    const done = await run("create_event", { ...args, ...OK });
    expect(done.ok).toBe(true);
    companyId = done.data.company.id;
    expect(done.data.company).toMatchObject({ standalone: true, booking_calendar_id: calendarId });
    expect(done.data.sessions).toHaveLength(1);
    expect(done.data.sessions[0].starts_at).toContain("2027-01-20");

    const dup = await run("create_event", { name: "Again", slug });
    expect(dup).toMatchObject({ ok: false, error: "invalid_args" });

    const page = await request(app).get(`/api/public/event-marketing/${slug}`);
    expect(page.status).toBe(200);
    expect(page.body.companies.map((c: any) => c.id)).toEqual([companyId]);
    expect(page.body.booking_calendar).toMatchObject({ id: calendarId, title_es: "Llamada gratis" });

    const tabsBack = await run("set_event_standalone", { company_id: companyId, standalone: false, ...OK });
    expect(tabsBack.data.company.standalone).toBe(false);
    const page2 = await request(app).get(`/api/public/event-marketing/${slug}`);
    expect(page2.body.companies.length).toBeGreaterThan(1);

    const renamed = await run("update_event", { company_id: companyId, welcome_heading_es: "Hola", ...OK });
    expect(renamed.data.company.welcome_heading_es).toBe("Hola");
  });

  it("public booking: free slots, book one, same slot refused, list_appointments shows it", async () => {
    const slots = await request(app).get(`/api/public/booking/${calendarId}/slots`);
    expect(slots.status).toBe(200);
    const first = slots.body.days[0].slots[0] as string;
    expect(first).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:00$/);

    const body = { company_slug: slug, starts_at: first, first_name: "Vi", last_name: RUN, email: `${RUN}@example.test`, phone: "9095550100", preferred_language: "es" };
    const booked = await request(app).post(`/api/public/booking/${calendarId}/book`).send(body);
    expect(booked.status).toBe(201);
    expect(booked.body).toMatchObject({ ok: true, starts_at: first });

    const again = await request(app).post(`/api/public/booking/${calendarId}/book`).send({ ...body, email: `b${RUN}@example.test` });
    expect(again.status).toBe(409);

    const after = await request(app).get(`/api/public/booking/${calendarId}/slots`);
    expect(after.body.days.flatMap((d: any) => d.slots)).not.toContain(first);

    const appts = await run("list_appointments", { calendar_id: calendarId });
    expect(appts.data.appointments[0]).toMatchObject({ name: `Vi ${RUN}`, status: "booked", language: "es", event_page: `Vitest Booking ${RUN}` });
  });

  it("attach_calendar_to_event detach removes it from the page; a turned-off calendar can't be attached", async () => {
    const off = await run("attach_calendar_to_event", { company_id: companyId, detach: true, ...OK });
    expect(off.data.company.booking_calendar_id).toBeNull();
    const page = await request(app).get(`/api/public/event-marketing/${slug}`);
    expect(page.body.booking_calendar).toBeNull();

    await run("update_booking_calendar", { calendar_id: calendarId, is_active: false, ...OK });
    const refused = await run("attach_calendar_to_event", { company_id: companyId, calendar_id: calendarId });
    expect(refused.ok).toBe(false);
    expect((await request(app).get(`/api/public/booking/${calendarId}/slots`)).status).toBe(404);
  });
});
