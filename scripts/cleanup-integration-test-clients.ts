/**
 * Purge leftover integration-test fixtures from the shared DB.
 *
 *   npx tsx scripts/cleanup-integration-test-clients.ts
 *   npx tsx scripts/cleanup-integration-test-clients.ts --dry-run
 *
 * Deletes clients whose email ends with @example.test, @affiliate.test, or
 * @example.com (wizard seeds), plus matching funding_applications, referrers,
 * labels, tickets, MCP OAuth vitest clients, +1555 phones, etc.
 * Cascades cases/tasks/payments via FKs on clients.
 */
import "dotenv/config";
import mysql from "mysql2/promise";
import {
  purgeAllIntegrationTestClients,
  purgeAllIntegrationTestFundingApplications,
  purgeAllIntegrationTestOrphans,
} from "../api/testDbCleanup";

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  if (!process.env.DB_HOST) {
    console.error("DB_HOST required (.env)");
    process.exit(1);
  }
  const pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 4000),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl: { rejectUnauthorized: true },
    connectionLimit: 2,
  });

  try {
    const previews: Array<[string, string]> = [
      [
        "clients",
        `SELECT COUNT(*) AS c FROM clients
         WHERE email LIKE '%@example.test' OR email LIKE '%@affiliate.test'
            OR email LIKE '%@example.com'
            OR (phone LIKE '+1555%' AND (email IS NULL OR email = ''))`,
      ],
      [
        "funding_applications",
        `SELECT COUNT(*) AS c FROM funding_applications
         WHERE email LIKE '%@example.test' OR email LIKE '%@affiliate.test'
            OR email LIKE '%@example.com'`,
      ],
      [
        "referrers",
        `SELECT COUNT(*) AS c FROM referrers
         WHERE email LIKE '%@example.test' OR email LIKE '%@affiliate.test'`,
      ],
      [
        "labels",
        `SELECT COUNT(*) AS c FROM labels
         WHERE slug LIKE 'pipe_lbl_%' OR slug LIKE 'vitest_%'`,
      ],
      [
        "mcp_oauth_clients",
        `SELECT COUNT(*) AS c FROM mcp_oauth_clients
         WHERE client_id LIKE 'vitest-%' OR client_id LIKE 'claude-vitest-%'`,
      ],
      [
        "admin_phone_numbers +1555/Vitest",
        `SELECT COUNT(*) AS c FROM admin_phone_numbers
         WHERE e164 LIKE '+1555%' OR friendly_name LIKE 'Vitest%'
            OR friendly_name LIKE 'AI tools OFG%'`,
      ],
      [
        "contacts test emails",
        `SELECT COUNT(*) AS c FROM contacts
         WHERE email LIKE '%@example.test' OR email LIKE '%@affiliate.test'`,
      ],
      [
        "admins @example.test",
        `SELECT COUNT(*) AS c FROM admins WHERE email LIKE '%@example.test'`,
      ],
      [
        "affiliates test emails",
        `SELECT COUNT(*) AS c FROM affiliates
         WHERE email LIKE '%@example.test' OR email LIKE '%@affiliate.test'`,
      ],
    ];

    console.log("Preview counts:");
    for (const [label, sql] of previews) {
      try {
        const [rows] = await pool.query(sql);
        const c = Number((rows as Array<{ c: number }>)[0]?.c ?? 0);
        console.log(`  ${label}: ${c}`);
      } catch (err) {
        console.log(`  ${label}: ERR ${(err as Error).message}`);
      }
    }

    if (dryRun) {
      console.log("Dry run — no deletes.");
      return;
    }

    const fundDeleted = await purgeAllIntegrationTestFundingApplications(pool);
    console.log(
      `Deleted ${fundDeleted} funding application / funding doc row(s).`,
    );
    const orphanCounts = await purgeAllIntegrationTestOrphans(pool);
    for (const [k, v] of Object.entries(orphanCounts)) {
      if (v > 0) console.log(`Deleted ${v} ${k} row(s).`);
    }
    const deleted = await purgeAllIntegrationTestClients(pool);
    console.log(`Deleted ${deleted} client row(s).`);
    // Social DM test senders (socialDm.integration.test: social_user_id "sdm<timestamp>_…") — they showed
    // up in the live Social inbox when a run was cut off before its afterAll.
    const socialRx = "^sdm[0-9]{10,}_";
    await pool.query(
      `DELETE m FROM conversation_messages m JOIN conversations cv ON cv.id = m.conversation_id
       JOIN conversation_unknown_contacts u ON u.id = cv.unknown_contact_id WHERE u.social_user_id REGEXP ?`,
      [socialRx],
    );
    await pool.query(
      `DELETE cv FROM conversations cv JOIN conversation_unknown_contacts u ON u.id = cv.unknown_contact_id
       WHERE u.social_user_id REGEXP ?`,
      [socialRx],
    );
    const [soc] = await pool.query(`DELETE FROM conversation_unknown_contacts WHERE social_user_id REGEXP ?`, [socialRx]);
    const socDeleted = Number((soc as { affectedRows?: number }).affectedRows ?? 0);
    if (socDeleted) console.log(`Deleted ${socDeleted} test social sender(s).`);
    // Event-marketing fixtures ("Vitest School", slug vt-…): child rows cascade from the company.
    const [ev] = await pool.query(`DELETE FROM event_companies WHERE slug LIKE 'vt-%' OR name LIKE 'Vitest%'`);
    const evDeleted = Number((ev as { affectedRows?: number }).affectedRows ?? 0);
    if (evDeleted) console.log(`Deleted ${evDeleted} test event compan(ies).`);
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
