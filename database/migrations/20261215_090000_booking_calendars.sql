-- Booking calendars (1:1 call scheduling on event pages) + standalone event pages.
-- Times are America/Los_Angeles wall clock, like event_sessions.

CREATE TABLE IF NOT EXISTS `booking_calendars` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(200) NOT NULL,
  `title_en` VARCHAR(255) NOT NULL,
  `title_es` VARCHAR(255) NOT NULL,
  `duration_minutes` SMALLINT UNSIGNED NOT NULL DEFAULT 30,
  `buffer_minutes` SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'Gap kept free after each call',
  `min_notice_hours` SMALLINT UNSIGNED NOT NULL DEFAULT 2 COMMENT 'Earliest a slot can be booked from now',
  `max_days_ahead` SMALLINT UNSIGNED NOT NULL DEFAULT 30,
  `host_admin_id` INT UNSIGNED DEFAULT NULL COMMENT 'Who takes the calls (gets the booking email)',
  `location_en` VARCHAR(500) DEFAULT NULL COMMENT 'e.g. Phone call / Zoom link',
  `location_es` VARCHAR(500) DEFAULT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_booking_calendars_active` (`is_active`),
  CONSTRAINT `fk_booking_calendars_host` FOREIGN KEY (`host_admin_id`) REFERENCES `admins` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `booking_calendar_hours` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `calendar_id` INT UNSIGNED NOT NULL,
  `weekday` TINYINT UNSIGNED NOT NULL COMMENT '0=Sunday … 6=Saturday',
  `start_time` TIME NOT NULL,
  `end_time` TIME NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_booking_hours_calendar` (`calendar_id`, `weekday`),
  CONSTRAINT `fk_booking_hours_calendar` FOREIGN KEY (`calendar_id`) REFERENCES `booking_calendars` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `booking_appointments` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `calendar_id` INT UNSIGNED NOT NULL,
  `company_id` INT UNSIGNED DEFAULT NULL COMMENT 'Event page it was booked from',
  `client_id` INT UNSIGNED DEFAULT NULL COMMENT 'Linked when the email matches a client',
  `starts_at` DATETIME NOT NULL COMMENT 'Wall time in America/Los_Angeles',
  `ends_at` DATETIME NOT NULL,
  `first_name` VARCHAR(100) NOT NULL,
  `last_name` VARCHAR(100) NOT NULL,
  `email` VARCHAR(255) NOT NULL,
  `phone` VARCHAR(30) NOT NULL,
  `preferred_language` ENUM('en','es') NOT NULL DEFAULT 'en',
  `notes` VARCHAR(1000) DEFAULT NULL,
  `status` ENUM('booked','cancelled','completed','no_show') NOT NULL DEFAULT 'booked',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_booking_appts_calendar_time` (`calendar_id`, `starts_at`),
  KEY `idx_booking_appts_company` (`company_id`),
  CONSTRAINT `fk_booking_appts_calendar` FOREIGN KEY (`calendar_id`) REFERENCES `booking_calendars` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_booking_appts_company` FOREIGN KEY (`company_id`) REFERENCES `event_companies` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_booking_appts_client` FOREIGN KEY (`client_id`) REFERENCES `clients` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Two statements: TiDB can't reference a column added in the same ALTER.
ALTER TABLE `event_companies`
  ADD COLUMN `standalone` TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Public page hides the other events tabs' AFTER `sort_order`;
ALTER TABLE `event_companies`
  ADD COLUMN `booking_calendar_id` INT UNSIGNED DEFAULT NULL COMMENT 'Booking calendar shown on the event page' AFTER `standalone`;
