-- Partners saved only in clients.referrer_id (old "referred by" field) never got a client_referrers
-- link, and round-report partner emails / resends read only client_referrers — so those partners
-- received nothing (e.g. Hector Gonzalez / Daniel Carrillo, Dec 10, 2026). Create the missing link
-- (primary, notify on) for every client whose legacy partner exists and is active.
-- Idempotent: the unique (client_id, referrer_id) key + NOT EXISTS make re-runs a no-op.
INSERT INTO client_referrers (client_id, referrer_id, role, sort_order, notify_on_round)
SELECT c.id, c.referrer_id,
       CASE WHEN EXISTS (SELECT 1 FROM client_referrers x WHERE x.client_id = c.id) THEN 'secondary' ELSE 'primary' END,
       (SELECT COUNT(*) FROM client_referrers x WHERE x.client_id = c.id),
       1
FROM clients c
JOIN referrers r ON r.id = c.referrer_id AND r.status = 'active'
WHERE c.referrer_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM client_referrers x WHERE x.client_id = c.id AND x.referrer_id = c.referrer_id);
