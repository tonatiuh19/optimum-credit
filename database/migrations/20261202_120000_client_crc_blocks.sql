-- Clients blocked in CRC (Dec 2, 2026). Simula's CRC export lists clients CRC cannot pull or dispute
-- for (invalid login, monitoring error, billing lapsed, needs a new report, missing documents). They
-- stayed "active" in OFG, so nobody saw they were stuck. One row per client + reason; a row is active
-- while fixed_at IS NULL. Fixing keeps the row as history; a later import re-blocks it (fixed_at NULL).
CREATE TABLE IF NOT EXISTS `client_crc_blocks` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `client_id` INT UNSIGNED NOT NULL,
  `reason` ENUM('invalid_login','monitoring_error','billing_lapsed','new_report','missing_documents') NOT NULL,
  `source` ENUM('import','manual') NOT NULL DEFAULT 'import',
  `source_ref` VARCHAR(120) DEFAULT NULL COMMENT 'Import name/date, e.g. simula-2026-12-02',
  `note` VARCHAR(500) DEFAULT NULL,
  `blocked_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `fixed_at` DATETIME DEFAULT NULL,
  `fixed_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `fixed_note` VARCHAR(500) DEFAULT NULL,
  `created_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_client_crc_block` (`client_id`, `reason`),
  KEY `idx_client_crc_blocks_active` (`fixed_at`, `reason`),
  CONSTRAINT `fk_client_crc_blocks_client` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
