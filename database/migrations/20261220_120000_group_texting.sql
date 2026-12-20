-- Group texting (Twilio Conversations group MMS) on staff-assigned OFG lines.
-- 1:1 texting keeps using Programmable Messaging + /api/webhooks/twilio/sms unchanged.
-- One ALTER per column: TiDB can't reference a column added in the same ALTER.

ALTER TABLE `admin_phone_numbers`
  ADD COLUMN `group_texting_enabled` TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Twilio Conversations autocreation on for group MMS';
ALTER TABLE `admin_phone_numbers`
  ADD COLUMN `group_texting_address_sid` VARCHAR(64) DEFAULT NULL COMMENT 'Twilio Conversations Address Configuration SID (IG...)';

ALTER TABLE `conversations`
  ADD COLUMN `is_group` TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Group MMS thread (no single client/contact)';
ALTER TABLE `conversations`
  ADD COLUMN `twilio_conversation_sid` VARCHAR(64) DEFAULT NULL COMMENT 'Twilio Conversations CH... for group threads';
ALTER TABLE `conversations`
  ADD COLUMN `group_name` VARCHAR(200) DEFAULT NULL;
ALTER TABLE `conversations`
  ADD COLUMN `group_origin` ENUM('staff','phone') DEFAULT NULL COMMENT 'staff = created in OFG; phone = someone texted a group that includes our line';
ALTER TABLE `conversations`
  ADD COLUMN `group_parent_conversation_id` INT UNSIGNED DEFAULT NULL COMMENT 'Earlier group this one continues (members changed on the phone side)';
ALTER TABLE `conversations`
  ADD UNIQUE KEY `uq_conversations_twilio_sid` (`twilio_conversation_sid`);
ALTER TABLE `conversations`
  ADD KEY `idx_conversations_group` (`is_group`, `ofg_number_id`, `status`);

CREATE TABLE IF NOT EXISTS `conversation_group_members` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `conversation_id` INT UNSIGNED NOT NULL,
  `phone_e164` VARCHAR(20) NOT NULL,
  `client_id` INT UNSIGNED DEFAULT NULL,
  `contact_id` INT UNSIGNED DEFAULT NULL,
  `unknown_contact_id` INT UNSIGNED DEFAULT NULL,
  `twilio_participant_sid` VARCHAR(64) DEFAULT NULL,
  `removed_at` DATETIME DEFAULT NULL,
  `removed_reason` ENUM('staff','opt_out','phone_side','sync') DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_group_member_phone` (`conversation_id`, `phone_e164`),
  KEY `idx_group_member_phone` (`phone_e164`),
  KEY `idx_group_member_client` (`client_id`),
  CONSTRAINT `fk_group_member_conversation` FOREIGN KEY (`conversation_id`) REFERENCES `conversations` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_group_member_client` FOREIGN KEY (`client_id`) REFERENCES `clients` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_group_member_contact` FOREIGN KEY (`contact_id`) REFERENCES `contacts` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_group_member_unknown` FOREIGN KEY (`unknown_contact_id`) REFERENCES `conversation_unknown_contacts` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `twilio_conversation_events` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `idempotency_key` VARCHAR(191) NOT NULL COMMENT 'EventType + SIDs: Twilio retries are processed once',
  `event_type` VARCHAR(60) NOT NULL,
  `conversation_sid` VARCHAR(64) DEFAULT NULL,
  `message_sid` VARCHAR(64) DEFAULT NULL,
  `participant_sid` VARCHAR(64) DEFAULT NULL,
  `payload_json` JSON DEFAULT NULL,
  `status` ENUM('received','processed','ignored','failed') NOT NULL DEFAULT 'received',
  `note` VARCHAR(500) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `processed_at` DATETIME DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_twilio_conv_event_key` (`idempotency_key`),
  KEY `idx_twilio_conv_event_conv` (`conversation_sid`),
  KEY `idx_twilio_conv_event_status` (`status`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
