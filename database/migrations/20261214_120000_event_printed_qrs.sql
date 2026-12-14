-- Printed QR codes that already exist on physical material (banners, tents).
-- Each one can be attached to a single event session from Admin → Event Marketing;
-- while that session is upcoming the QR sends people to its registration page,
-- otherwise it falls back to fallback_url. Changing it needs no reprint or deploy.
CREATE TABLE IF NOT EXISTS `event_printed_qrs` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `path` VARCHAR(255) NOT NULL COMMENT 'Exact path encoded in the printed QR, e.g. /e/ofy/s/ofy-chino-1001 or / (homepage)',
  `label` VARCHAR(200) NOT NULL,
  `session_id` INT UNSIGNED DEFAULT NULL COMMENT 'Attached event session; NULL = use fallback_url',
  `fallback_url` VARCHAR(500) NOT NULL COMMENT 'Where the QR goes when no upcoming session is attached',
  `scan_count` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'Redirect hits (not counted for the homepage)',
  `last_scan_at` DATETIME DEFAULT NULL,
  `updated_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_event_printed_qrs_path` (`path`),
  KEY `idx_event_printed_qrs_session` (`session_id`),
  CONSTRAINT `fk_event_printed_qrs_session` FOREIGN KEY (`session_id`) REFERENCES `event_sessions`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `event_printed_qrs` (`path`, `label`, `fallback_url`) VALUES
  ('/e/ofy/s/ofy-chino-1001', 'Groundwork banner (OFY Chino)', 'https://www.ofgllc.com/get-credit-report'),
  ('/', 'Tent (ofgllc.com homepage)', '/');
