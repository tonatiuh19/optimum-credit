-- Chrome extension "Send report to OFG": per-staff, revocable tokens.
-- Only the SHA-256 of the token is stored; the raw token is shown/sent to the extension once.
-- A token only works on the report upload routes (identify, client lookup, start report).
CREATE TABLE IF NOT EXISTS `admin_report_extension_tokens` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `admin_id` INT UNSIGNED NOT NULL,
  `token_hash` CHAR(64) NOT NULL,
  `label` VARCHAR(120) DEFAULT NULL COMMENT 'Browser / device shown in Profile',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `last_used_at` DATETIME DEFAULT NULL,
  `expires_at` DATETIME NOT NULL,
  `revoked_at` DATETIME DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_arxt_token_hash` (`token_hash`),
  KEY `idx_arxt_admin` (`admin_id`, `revoked_at`),
  CONSTRAINT `fk_arxt_admin` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
