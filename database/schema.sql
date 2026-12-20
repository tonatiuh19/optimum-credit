-- Optimum Credit Database Schema
-- Last updated: 2026-08-01
-- Compatible with: TiDB Cloud Serverless (MySQL 8.0)
-- This file mirrors the latest applied migrations and is the source of truth
-- for table structure. Modify via migrations under database/migrations/

-- ============================================================================
-- DROP placeholder users table from initial scaffold
-- ============================================================================
DROP TABLE IF EXISTS `users`;

-- ============================================================================
-- ADMINS (separate from clients) — Optimum Credit team members
-- ============================================================================
CREATE TABLE IF NOT EXISTS `admins` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `email` VARCHAR(255) NOT NULL UNIQUE,
  `first_name` VARCHAR(100) NOT NULL,
  `last_name` VARCHAR(100) NOT NULL,
  `phone` VARCHAR(20) DEFAULT NULL,
  `role` ENUM('super_admin','admin','agent','affiliate','underwriter') NOT NULL DEFAULT 'admin' COMMENT 'underwriter = funding board only (outside partner)',
  `status` ENUM('active','inactive','suspended') NOT NULL DEFAULT 'active',
  `preferred_language` ENUM('en','es') NOT NULL DEFAULT 'en' COMMENT 'Admin UI/comms language preference',
  `language_owner_for` ENUM('en','es') DEFAULT NULL COMMENT 'Language-owner role for client/task routing (en|es); NULL = not an owner',
  `avatar_url` VARCHAR(500) DEFAULT NULL,
  `notification_prefs_json` JSON DEFAULT NULL COMMENT 'Per-admin channel×event toggles: { email|in_app|sms: { event_key: bool } }',
  `voice_available` TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Browser softphone registered for inbound on assigned OFG line',
  `call_forwarding_enabled` TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Also ring personal phone on inbound',
  `call_forwarding_phone` VARCHAR(20) DEFAULT NULL COMMENT 'E.164 cell for simultaneous ring',
  `voicemail_enabled` TINYINT(1) DEFAULT NULL COMMENT 'NULL = inherit org default from system_settings',
  `productivity_profile` VARCHAR(20) DEFAULT NULL COMMENT 'GF-8 scorecard profile: ops | sales; NULL = not scored',
  `slack_user_id` VARCHAR(20) DEFAULT NULL COMMENT 'Slack member id (U...) for scorecard DMs / Slack metrics',
  `voicemail_greeting_text` TEXT DEFAULT NULL,
  `voicemail_greeting_url` VARCHAR(500) DEFAULT NULL,
  `last_login_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_admins_status` (`status`),
  KEY `idx_admins_role` (`role`),
  KEY `idx_admins_preferred_language` (`preferred_language`),
  UNIQUE KEY `uq_admins_language_owner_for` (`language_owner_for`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `admin_otp_codes` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `admin_id` INT UNSIGNED NOT NULL,
  `code_hash` VARCHAR(255) NOT NULL,
  `purpose` ENUM('login','email_verify') NOT NULL DEFAULT 'login',
  `expires_at` DATETIME NOT NULL,
  `consumed_at` DATETIME DEFAULT NULL,
  `attempts` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `ip_address` VARCHAR(45) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_admin_otp_admin_id` (`admin_id`),
  KEY `idx_admin_otp_expires` (`expires_at`),
  CONSTRAINT `fk_admin_otp_admin` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `admin_sessions` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `admin_id` INT UNSIGNED NOT NULL,
  `token_hash` VARCHAR(255) NOT NULL UNIQUE,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `ip_address` VARCHAR(45) DEFAULT NULL,
  `user_agent` VARCHAR(500) DEFAULT NULL,
  `expires_at` DATETIME NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_admin_sessions_admin` (`admin_id`),
  KEY `idx_admin_sessions_active` (`is_active`),
  KEY `idx_admin_sessions_expires` (`expires_at`),
  CONSTRAINT `fk_admin_sessions_admin` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- AFFILIATES (linked to admins.role='affiliate' via admin_id)
-- ============================================================================
CREATE TABLE IF NOT EXISTS `affiliates` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `admin_id` INT UNSIGNED DEFAULT NULL,
  `email` VARCHAR(255) NOT NULL UNIQUE,
  `first_name` VARCHAR(100) NOT NULL,
  `last_name` VARCHAR(100) NOT NULL,
  `phone` VARCHAR(20) DEFAULT NULL,
  `plan` ENUM('standard','master','sub_affiliate') NOT NULL DEFAULT 'standard',
  `monthly_price_cents` INT UNSIGNED NOT NULL DEFAULT 20000,
  `commission_rate_bps` INT UNSIGNED NOT NULL DEFAULT 1000,
  `parent_override_rate_bps` INT UNSIGNED NOT NULL DEFAULT 500,
  `parent_affiliate_id` INT UNSIGNED DEFAULT NULL,
  `status` ENUM('invited','active','inactive','suspended') NOT NULL DEFAULT 'invited',
  `subscription_status` ENUM('none','pending','active','past_due','cancelled','comped') NOT NULL DEFAULT 'none',
  `referral_code` VARCHAR(32) NOT NULL UNIQUE,
  `slug` VARCHAR(64) DEFAULT NULL,
  `default_landing` ENUM('credit_analysis','pricing') NOT NULL DEFAULT 'credit_analysis',
  `bio` TEXT DEFAULT NULL,
  `notes` TEXT DEFAULT NULL,
  `avatar_url` VARCHAR(500) DEFAULT NULL,
  `social_facebook` VARCHAR(255) DEFAULT NULL,
  `social_instagram` VARCHAR(255) DEFAULT NULL,
  `social_tiktok` VARCHAR(255) DEFAULT NULL,
  `social_linkedin` VARCHAR(255) DEFAULT NULL,
  `stripe_customer_id` VARCHAR(255) DEFAULT NULL,
  `stripe_subscription_id` VARCHAR(255) DEFAULT NULL,
  `anet_subscription_id` VARCHAR(64) DEFAULT NULL,
  `anet_customer_profile_id` VARCHAR(64) DEFAULT NULL,
  `anet_payment_profile_id` VARCHAR(64) DEFAULT NULL,
  `setup_fee_paid_at` DATETIME DEFAULT NULL,
  `subscription_started_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_affiliates_admin` (`admin_id`),
  UNIQUE KEY `uq_affiliates_slug` (`slug`),
  KEY `idx_affiliates_referral` (`referral_code`),
  KEY `idx_affiliates_parent` (`parent_affiliate_id`),
  KEY `idx_affiliates_plan` (`plan`),
  KEY `idx_affiliates_status` (`status`),
  KEY `idx_affiliates_subscription` (`subscription_status`),
  CONSTRAINT `fk_affiliates_admin` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_affiliates_parent` FOREIGN KEY (`parent_affiliate_id`) REFERENCES `affiliates`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `affiliate_invite_links` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `token` VARCHAR(64) NOT NULL,
  `slug` VARCHAR(64) DEFAULT NULL
    COMMENT 'Optional public path segment; NULL = use token in URL',
  `kind` ENUM('evergreen','one_time') NOT NULL DEFAULT 'evergreen',
  `label` VARCHAR(120) DEFAULT NULL,
  `plan` ENUM('standard','master','sub_affiliate') NOT NULL DEFAULT 'standard',
  `parent_affiliate_id` INT UNSIGNED DEFAULT NULL
    COMMENT 'Required when plan=sub_affiliate — master parent',
  `is_enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `max_uses` INT UNSIGNED DEFAULT NULL
    COMMENT 'NULL = unlimited (evergreen); typically 1 for one_time',
  `use_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `expires_at` DATETIME DEFAULT NULL,
  `created_by_admin_id` INT UNSIGNED NOT NULL,
  `last_used_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_aff_invite_token` (`token`),
  UNIQUE KEY `uq_aff_invite_slug` (`slug`),
  KEY `idx_aff_invite_enabled` (`is_enabled`),
  KEY `idx_aff_invite_creator` (`created_by_admin_id`),
  KEY `idx_aff_invite_parent` (`parent_affiliate_id`),
  CONSTRAINT `fk_aff_invite_creator`
    FOREIGN KEY (`created_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_aff_invite_parent`
    FOREIGN KEY (`parent_affiliate_id`) REFERENCES `affiliates`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `affiliate_link_clicks` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `affiliate_id` INT UNSIGNED NOT NULL,
  `slug` VARCHAR(64) NOT NULL,
  `landing` ENUM('credit_analysis','pricing','other') NOT NULL DEFAULT 'other',
  `ip_address` VARCHAR(45) DEFAULT NULL,
  `user_agent` VARCHAR(500) DEFAULT NULL,
  `referer` VARCHAR(500) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_aff_clicks_affiliate` (`affiliate_id`),
  KEY `idx_aff_clicks_created` (`created_at`),
  CONSTRAINT `fk_aff_clicks_affiliate` FOREIGN KEY (`affiliate_id`) REFERENCES `affiliates`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `affiliate_commissions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `affiliate_id` INT UNSIGNED NOT NULL,
  `client_id` INT UNSIGNED DEFAULT NULL,
  `payment_id` INT UNSIGNED DEFAULT NULL,
  `source_affiliate_id` INT UNSIGNED DEFAULT NULL,
  `kind` ENUM('enrollment','override','manual') NOT NULL DEFAULT 'enrollment',
  `amount_cents` INT NOT NULL,
  `rate_bps` INT UNSIGNED DEFAULT NULL,
  `base_amount_cents` INT UNSIGNED DEFAULT NULL,
  `status` ENUM('pending','approved','paid','void') NOT NULL DEFAULT 'pending',
  `notes` VARCHAR(500) DEFAULT NULL,
  `created_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `paid_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_aff_comm_payment_kind_aff` (`payment_id`, `kind`, `affiliate_id`),
  KEY `idx_aff_comm_affiliate` (`affiliate_id`),
  KEY `idx_aff_comm_client` (`client_id`),
  KEY `idx_aff_comm_status` (`status`),
  KEY `idx_aff_comm_payment` (`payment_id`),
  CONSTRAINT `fk_aff_comm_affiliate` FOREIGN KEY (`affiliate_id`) REFERENCES `affiliates`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_aff_comm_client` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- PACKAGES (service packages: Standard / Complex / Tradeline)
-- ============================================================================
CREATE TABLE IF NOT EXISTS `packages` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `slug` VARCHAR(50) NOT NULL UNIQUE,
  `name` VARCHAR(100) NOT NULL,
  `subtitle` VARCHAR(150) DEFAULT NULL,
  `description` TEXT DEFAULT NULL,
  `price_cents` INT UNSIGNED NOT NULL,
  `compare_price_cents` INT UNSIGNED DEFAULT NULL COMMENT 'Original/list price for display (strikethrough)',
  `billing_interval` ENUM('one_time','monthly') NOT NULL DEFAULT 'one_time',
  `checkout_type` ENUM('fixed_price','tradeline_picker','subscription') NOT NULL DEFAULT 'fixed_price',
  `duration_months` TINYINT UNSIGNED NOT NULL DEFAULT 5,
  `features_json` JSON DEFAULT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_packages_active` (`is_active`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `packages` (`slug`,`name`,`subtitle`,`description`,`price_cents`,`compare_price_cents`,`billing_interval`,`checkout_type`,`duration_months`,`features_json`,`is_active`,`sort_order`) VALUES
  ('standard','Standard Repair','Standard Credit Files','Best for standard credit files with common negative items. Covers the most common negative credit items and standard dispute needs in one flat payment.',149700,199000,'one_time','fixed_price',5,
   JSON_ARRAY('Late Payments','Collections','Hard Inquiries','Charge-Offs','Personal Info Errors','Incorrect Balances','Duplicate Accounts'),1,1),
  ('complex','Complex Repair','Serious Derogatory Items','Best for files with serious derogatory items requiring advanced strategy. Includes everything in Standard Repair plus more complex negative items that require a stronger approach.',249700,299000,'one_time','fixed_price',5,
   JSON_ARRAY('Everything in Standard Repair','Chapter 7 & 13 Bankruptcies','Student Loans','Tax Liens','Medical Bills','Judgments & Foreclosures','Foreclosures','Repossessions','Bureau Inconsistencies','Charge-Offs (advanced furnisher disputes)','Identity & Fraud Items'),1,2),
  ('tradeline','Tradeline','High-Impact Credit Boost','Select authorized-user tradelines below. Total is based on your selections.',0,NULL,'one_time','tradeline_picker',5,
   JSON_ARRAY('Consultation — review your profile and recommend trade lines','Account Placement — authorized user on a seasoned account','Reporting — updates on your credit report in 30–60 days'),1,3),
  ('inquiries_removal','Inquiries Removal','Expedited','Get negative inquiries removed from your credit report. We work to remove hard inquiries that negatively impact your credit score.',60000,80000,'one_time','fixed_price',1,
   JSON_ARRAY('Fast & reliable hard inquiry removal','Increase your credit score','Professional dispute process with bureaus and creditors','Submit your request with credit report details','We handle all disputes with the bureaus','See results in 30–60 days on your updated report'),1,4),
  ('peace_of_mind','Peace of Mind Plan','Exclusive for Optimum Clients','Unlimited support and priority service for clients who have completed credit repair. Eligibility: available after completing a credit repair service.',4999,8000,'monthly','subscription',1,
   JSON_ARRAY('Unlimited credit repair support','Priority service and faster response times','Continuous credit monitoring & disputes','Hassle-free assistance — no extra charges'),1,5)
ON DUPLICATE KEY UPDATE `name`=VALUES(`name`);

CREATE TABLE IF NOT EXISTS `tradeline_products` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `slug` VARCHAR(80) NOT NULL UNIQUE,
  `name` VARCHAR(120) NOT NULL,
  `details` TEXT NOT NULL,
  `price_cents` INT UNSIGNED NOT NULL,
  `compare_price_cents` INT UNSIGNED DEFAULT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_tradeline_products_active` (`is_active`, `sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `tradeline_products` (`slug`, `name`, `details`, `price_cents`, `compare_price_cents`, `sort_order`) VALUES
  ('capital_one', 'CapitalOne', '$3000 credit limit, 4 years', 105000, 150000, 1),
  ('barclays_aviator', 'Barclays Aviator', 'Limit $21200, Age: 3 Yrs, Statement Date: 16TH, Post Date: 19TH', 125000, 160000, 2),
  ('pnc_bank', 'PNC Bank', 'Limit $17500, Age: 3 Yrs, Statement Date: 1ST, Post Date: 10TH', 125000, 160000, 3),
  ('us_bank_2020_20k', '2020 US Bank 20K', 'Limit $20000, Age: 5 Yrs, Statement/Closing Date: 3rd', 192500, 240000, 4),
  ('chase_2022_18k', '2022 Chase 18K', 'Limit $18000, Almost 3 years, Statement/Closing Date: 18th', 175000, 220000, 5),
  ('capital_one_2022_13_5k', '2022 CapitalOne 13.5K', '$13,500 credit limit, 3 years History, Closing 2nd', 165000, 220000, 6),
  ('us_bank_2015_20k', '2015 US BANK 20k', 'Limit $20000, Age: 10.5 Yrs, Statement/Closing Date: 1ST', 207500, 250000, 7),
  ('us_bank_2019_16_2k', '2019 US Bank 16.2K', 'Limit $16200, Age: 6.5 Yrs, Statement/Closing Date: 2nd', 189500, 220000, 8)
ON DUPLICATE KEY UPDATE `name`=VALUES(`name`);

CREATE TABLE IF NOT EXISTS `client_tradeline_selections` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `client_id` INT UNSIGNED NOT NULL,
  `payment_id` INT UNSIGNED NOT NULL,
  `tradeline_product_id` INT UNSIGNED NOT NULL,
  `product_name` VARCHAR(120) NOT NULL,
  `product_details` TEXT NOT NULL,
  `price_cents` INT UNSIGNED NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_tradeline_sel_client` (`client_id`),
  KEY `idx_tradeline_sel_payment` (`payment_id`),
  CONSTRAINT `fk_tradeline_sel_client` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_tradeline_sel_payment` FOREIGN KEY (`payment_id`) REFERENCES `payments`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_tradeline_sel_product` FOREIGN KEY (`tradeline_product_id`) REFERENCES `tradeline_products`(`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `client_subscriptions` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `client_id` INT UNSIGNED NOT NULL,
  `package_id` INT UNSIGNED NOT NULL,
  `anet_subscription_id` VARCHAR(64) NOT NULL,
  `status` ENUM('active','cancelled','suspended','expired') NOT NULL DEFAULT 'active',
  `amount_cents` INT UNSIGNED NOT NULL,
  `billing_interval` ENUM('monthly') NOT NULL DEFAULT 'monthly',
  `started_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `cancelled_at` DATETIME DEFAULT NULL,
  `next_billing_at` DATE DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_client_sub_anet` (`anet_subscription_id`),
  KEY `idx_client_sub_client` (`client_id`),
  KEY `idx_client_sub_status` (`status`),
  CONSTRAINT `fk_client_sub_client` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_client_sub_package` FOREIGN KEY (`package_id`) REFERENCES `packages`(`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- REFERRERS / PARTNERS (Realtor-Broker, one-off, affiliate-linked)
-- Applied by: 20260804_170000_referral_owners_admin_docs.sql
-- ============================================================================
CREATE TABLE IF NOT EXISTS `referrers` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `category` ENUM('realtor_broker','one_off','affiliate_partner') NOT NULL,
  `first_name` VARCHAR(100) NOT NULL,
  `last_name` VARCHAR(100) NOT NULL,
  `email` VARCHAR(255) DEFAULT NULL,
  `phone` VARCHAR(20) DEFAULT NULL,
  `company` VARCHAR(255) DEFAULT NULL,
  `affiliate_id` INT UNSIGNED DEFAULT NULL COMMENT 'Optional link when category=affiliate_partner',
  `preferred_language` ENUM('en','es') NOT NULL DEFAULT 'en',
  `notes` TEXT DEFAULT NULL,
  `status` ENUM('active','inactive') NOT NULL DEFAULT 'active',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_referrers_category` (`category`),
  KEY `idx_referrers_email` (`email`),
  KEY `idx_referrers_affiliate` (`affiliate_id`),
  KEY `idx_referrers_status` (`status`),
  CONSTRAINT `fk_referrers_affiliate` FOREIGN KEY (`affiliate_id`) REFERENCES `affiliates`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- CLIENTS (replaces placeholder `users`)
-- ============================================================================
CREATE TABLE IF NOT EXISTS `clients` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `email` VARCHAR(255) DEFAULT NULL,
  `first_name` VARCHAR(100) NOT NULL,
  `last_name` VARCHAR(100) NOT NULL,
  `phone` VARCHAR(20) DEFAULT NULL,
  `address_line1` VARCHAR(255) DEFAULT NULL,
  `address_line2` VARCHAR(255) DEFAULT NULL,
  `city` VARCHAR(100) DEFAULT NULL,
  `state` VARCHAR(50) DEFAULT NULL,
  `zip` VARCHAR(20) DEFAULT NULL,
  `ssn_last4` CHAR(4) DEFAULT NULL,
  `date_of_birth` DATE DEFAULT NULL,
  `preferred_language` ENUM('en','es') NOT NULL DEFAULT 'en',
  `assigned_admin_id` INT UNSIGNED DEFAULT NULL COMMENT 'Language-owner admin from admins.language_owner_for',
  -- Pipeline / process
  `package_id` INT UNSIGNED DEFAULT NULL,
  `pipeline_stage` ENUM(
    'prospect','new_client','docs_ready','round_1','round_2','round_3','round_4','round_5','completed','cancelled'
  ) NOT NULL DEFAULT 'new_client',
  `pipeline_stage_changed_at` DATETIME DEFAULT NULL,
  `activation_notified_at` DATETIME DEFAULT NULL
    COMMENT 'When signup activation SMS/email fan-out last ran (convert/payment)',
  `onboarding_alerted_at` DATETIME DEFAULT NULL
    COMMENT 'Posted to the #ofg-onboarding Slack channel (once per client)',
  -- Affiliate / referral routing
  `affiliate_id` INT UNSIGNED DEFAULT NULL,
  `referral_category` ENUM('realtor_broker','one_off','affiliate_partner') DEFAULT NULL
    COMMENT 'How this lead was referred; drives round-update routing',
  `referrer_id` INT UNSIGNED DEFAULT NULL COMMENT 'Partner who referred this client',
  -- Smart Credit / CMS logins
  `smart_credit_email` VARCHAR(255) DEFAULT NULL,
  `smart_credit_connected_at` DATETIME DEFAULT NULL,
  `myfreescorenow_email` VARCHAR(255) DEFAULT NULL,
  `cms_secrets_ciphertext` MEDIUMBLOB DEFAULT NULL COMMENT 'AES-GCM JSON: smart_credit + myfreescorenow passwords',
  `cms_secrets_iv` VARCHAR(64) DEFAULT NULL,
  `cms_secrets_tag` VARCHAR(64) DEFAULT NULL,
  -- Contract / e-signature
  `contract_signed_at` DATETIME DEFAULT NULL,
  `contract_signature_name` VARCHAR(150) DEFAULT NULL,
  `contract_signature_ip` VARCHAR(45) DEFAULT NULL,
  -- Stripe
  `stripe_customer_id` VARCHAR(255) DEFAULT NULL,
  -- Authorize.net — populated after first successful charge
  `anet_customer_profile_id` VARCHAR(64) DEFAULT NULL,
  `anet_payment_profile_id` VARCHAR(64) DEFAULT NULL,
  -- Status
  `status` ENUM('prospect','funding','pending_payment','onboarding','active','paused','blocked','cancelled') NOT NULL DEFAULT 'pending_payment',
  -- Prospect traffic light (semáforo) — prospects / web leads only
  `lead_temperature` ENUM('hot','warm','cold') DEFAULT NULL COMMENT 'Prospect traffic light; NULL for non-prospects',
  `lead_temperature_reasons` VARCHAR(500) DEFAULT NULL COMMENT 'Comma-separated reason codes',
  `lead_temperature_at` DATETIME DEFAULT NULL COMMENT 'When the color last changed',
  `analysis_reviewed_at` DATETIME DEFAULT NULL COMMENT 'Credit analysis reviewed with the prospect (button or 5+ min call)',
  `analysis_reviewed_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `call_scheduled_at` DATETIME DEFAULT NULL COMMENT 'Next scheduled call with the prospect',
  `lead_hot_stale_alerted_at` DATETIME DEFAULT NULL COMMENT 'Last 3-days-no-movement alert to Cesar',
  `lead_convert_suggested_at` DATETIME DEFAULT NULL COMMENT 'Ready-to-convert suggestion sent',
  `admin_notes` TEXT DEFAULT NULL COMMENT 'Internal notes visible only to admins',
  -- Credit Repair Cloud integration
  `crc_client_id` VARCHAR(64) DEFAULT NULL COMMENT 'Base64-encoded CRC lead/client ID from CRC API',
  `crc_synced_at` DATETIME DEFAULT NULL COMMENT 'Last successful sync with CRC API',
  `email_verified_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_clients_email` (`email`),
  KEY `idx_clients_status` (`status`),
  KEY `idx_clients_lead_temperature` (`lead_temperature`),
  KEY `idx_clients_pipeline_stage` (`pipeline_stage`),
  KEY `idx_clients_package` (`package_id`),
  KEY `idx_clients_affiliate` (`affiliate_id`),
  KEY `idx_clients_assigned_admin` (`assigned_admin_id`),
  KEY `idx_clients_referral_category` (`referral_category`),
  KEY `idx_clients_referrer` (`referrer_id`),
  KEY `idx_clients_crc_id` (`crc_client_id`),
  CONSTRAINT `fk_clients_package` FOREIGN KEY (`package_id`) REFERENCES `packages`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_clients_affiliate` FOREIGN KEY (`affiliate_id`) REFERENCES `affiliates`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_clients_assigned_admin` FOREIGN KEY (`assigned_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_clients_referrer` FOREIGN KEY (`referrer_id`) REFERENCES `referrers`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- CLIENT REFERRERS (up to 3 partners per client; clients.referrer_id kept as primary mirror)
-- Applied by: 20260828_183000_client_referrers_cms_report_alerts.sql
-- ============================================================================
CREATE TABLE IF NOT EXISTS `client_referrers` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `client_id` INT UNSIGNED NOT NULL,
  `referrer_id` INT UNSIGNED NOT NULL,
  `role` ENUM('primary','secondary','tertiary') NOT NULL DEFAULT 'primary',
  `sort_order` TINYINT UNSIGNED NOT NULL DEFAULT 0 COMMENT '0–2 display order',
  `notify_on_round` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_client_referrers_pair` (`client_id`, `referrer_id`),
  KEY `idx_client_referrers_client` (`client_id`),
  KEY `idx_client_referrers_referrer` (`referrer_id`),
  CONSTRAINT `fk_client_referrers_client`
    FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_client_referrers_referrer`
    FOREIGN KEY (`referrer_id`) REFERENCES `referrers`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `client_otp_codes` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `client_id` INT UNSIGNED NOT NULL,
  `code_hash` VARCHAR(255) NOT NULL,
  `purpose` ENUM('login','email_verify','onboarding') NOT NULL DEFAULT 'login',
  `expires_at` DATETIME NOT NULL,
  `consumed_at` DATETIME DEFAULT NULL,
  `attempts` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `ip_address` VARCHAR(45) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_client_otp_client` (`client_id`),
  KEY `idx_client_otp_expires` (`expires_at`),
  CONSTRAINT `fk_client_otp_client` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `client_sessions` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `client_id` INT UNSIGNED NOT NULL,
  `token_hash` VARCHAR(255) NOT NULL UNIQUE,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `ip_address` VARCHAR(45) DEFAULT NULL,
  `user_agent` VARCHAR(500) DEFAULT NULL,
  `expires_at` DATETIME NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_client_sessions_client` (`client_id`),
  KEY `idx_client_sessions_active` (`is_active`),
  KEY `idx_client_sessions_expires` (`expires_at`),
  CONSTRAINT `fk_client_sessions_client` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- PAYMENTS (Authorize.net)
-- ============================================================================
CREATE TABLE IF NOT EXISTS `payments` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `client_id` INT UNSIGNED NOT NULL,
  `package_id` INT UNSIGNED DEFAULT NULL,
  `case_id` INT UNSIGNED DEFAULT NULL COMMENT 'Linked credit repair case, set when payment originates from a split',
  `split_id` INT UNSIGNED DEFAULT NULL COMMENT 'payment_splits row that triggered this charge',
  `amount_cents` INT UNSIGNED NOT NULL,
  `currency` CHAR(3) NOT NULL DEFAULT 'USD',
  `status` ENUM('pending','succeeded','failed','refunded','cancelled') NOT NULL DEFAULT 'pending',
  `provider` ENUM('stripe','authorize_net','manual') NOT NULL DEFAULT 'authorize_net',
  `provider_transaction_id` VARCHAR(255) DEFAULT NULL UNIQUE,
  `provider_charge_id` VARCHAR(255) DEFAULT NULL,
  `failure_reason` TEXT DEFAULT NULL,
  `metadata_json` JSON DEFAULT NULL,
  `coupon_id` INT UNSIGNED DEFAULT NULL COMMENT 'Applied coupon, if any',
  `discount_cents` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'Discount amount applied in cents',
  `original_amount_cents` INT UNSIGNED DEFAULT NULL COMMENT 'Pre-discount amount (NULL if no coupon was used)',
  `paid_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_payments_client` (`client_id`),
  KEY `idx_payments_status` (`status`),
  KEY `idx_payments_paid_at` (`paid_at`),
  CONSTRAINT `fk_payments_client` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_payments_package` FOREIGN KEY (`package_id`) REFERENCES `packages`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_payments_case` FOREIGN KEY (`case_id`) REFERENCES `credit_repair_cases`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_payments_split` FOREIGN KEY (`split_id`) REFERENCES `payment_splits`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_payments_coupon` FOREIGN KEY (`coupon_id`) REFERENCES `coupons`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- CREDIT REPAIR CASES (one per engagement / package purchase)
-- ============================================================================
CREATE TABLE IF NOT EXISTS `credit_repair_cases` (
  `id`                        INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  `case_number`               VARCHAR(20)   DEFAULT NULL UNIQUE COMMENT 'e.g. CR-00001; set after INSERT via UPDATE',
  `client_id`                 INT UNSIGNED  NOT NULL,
  `package_id`                INT UNSIGNED  DEFAULT NULL,
  `pipeline_stage`            ENUM('prospect','new_client','docs_ready','round_1','round_2','round_3','round_4','round_5','completed','cancelled')
                                            NOT NULL DEFAULT 'new_client',
  `max_rounds`                TINYINT UNSIGNED NOT NULL DEFAULT 5
    COMMENT 'Max OFG progress rounds (5 default; staff may raise up to 24)',
  `next_dispute_target_date`  DATE DEFAULT NULL
    COMMENT 'Optional next dispute target for extended rounds (calendar)',
  `report_compare_mode` ENUM('baseline','chain') NOT NULL DEFAULT 'baseline'
    COMMENT 'baseline=vs enrollment; chain=vs prior After',
  `pipeline_stage_changed_at` DATETIME      DEFAULT NULL,
  `status`                    ENUM('active','completed','cancelled','on_hold')
                                            NOT NULL DEFAULT 'active',
  `notes`                     TEXT          DEFAULT NULL,
  `created_at`                DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`                DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_cases_client`  (`client_id`),
  KEY `idx_cases_stage`   (`pipeline_stage`),
  KEY `idx_cases_status`  (`status`),
  CONSTRAINT `fk_cases_client`  FOREIGN KEY (`client_id`)  REFERENCES `clients`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_cases_package` FOREIGN KEY (`package_id`) REFERENCES `packages`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Expected round-completion dates for calendar invites (iCal)
CREATE TABLE IF NOT EXISTS `case_round_schedules` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `case_id` INT UNSIGNED NOT NULL,
  `round_1_date` DATE NOT NULL,
  `round_2_date` DATE NOT NULL,
  `round_3_date` DATE NOT NULL,
  `round_4_date` DATE NOT NULL,
  `round_5_date` DATE NOT NULL,
  `extended_dates_json` JSON DEFAULT NULL
    COMMENT 'Optional target dates for rounds 6+ as {"6":"YYYY-MM-DD",...}',
  `interval_days` INT UNSIGNED NOT NULL DEFAULT 35 COMMENT 'Days between rounds used when prefilling',
  `calendar_uid_ns` VARCHAR(64) NOT NULL COMMENT 'Stable ICS UID namespace for update invites',
  `last_sent_at` DATETIME DEFAULT NULL,
  `last_sent_recipients` JSON DEFAULT NULL COMMENT 'Array of email addresses last notified',
  `calendar_send_count` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'Number of successful calendar email sends (drives ICS SEQUENCE)',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_case_round_schedules_case` (`case_id`),
  CONSTRAINT `fk_case_round_schedules_case`
    FOREIGN KEY (`case_id`) REFERENCES `credit_repair_cases`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- FUNDING APPLICATIONS (business funding intake — separate from Credit Repair)
-- ============================================================================
-- Audit trail for sensitive funding data (underwriter + staff access).
CREATE TABLE IF NOT EXISTS `funding_access_logs` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `admin_id` INT UNSIGNED NOT NULL,
  `funding_application_id` INT UNSIGNED NOT NULL,
  `action` ENUM('view_doc','upload_doc','request_doc','reveal_ssn','reveal_ein','status_change','note') NOT NULL,
  `document_id` INT UNSIGNED DEFAULT NULL,
  `detail` VARCHAR(255) DEFAULT NULL,
  `ip_address` VARCHAR(64) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_funding_access_app` (`funding_application_id`, `created_at`),
  KEY `idx_funding_access_admin` (`admin_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `funding_applications` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `public_token` CHAR(36) NOT NULL,
  `funding_type` ENUM('credit_card_stacking','bank_statements') NOT NULL,
  `status` ENUM(
    'draft','awaiting_docs','submitted','under_review','complete','converted','cancelled'
  ) NOT NULL DEFAULT 'draft',
  `first_name` VARCHAR(100) NOT NULL,
  `last_name` VARCHAR(100) NOT NULL,
  `email` VARCHAR(255) DEFAULT NULL,
  `phone` VARCHAR(30) DEFAULT NULL,
  `postal_code` VARCHAR(20) DEFAULT NULL,
  `state` VARCHAR(50) DEFAULT NULL,
  `preferred_language` ENUM('en','es') NOT NULL DEFAULT 'en',
  `llc_name` VARCHAR(255) DEFAULT NULL,
  `llc_address` VARCHAR(500) DEFAULT NULL,
  `secrets_ciphertext` MEDIUMBLOB DEFAULT NULL,
  `secrets_iv` VARCHAR(64) DEFAULT NULL,
  `secrets_tag` VARCHAR(64) DEFAULT NULL,
  `client_id` INT UNSIGNED DEFAULT NULL,
  `converted_prospect_client_id` INT UNSIGNED DEFAULT NULL,
  `converted_at` DATETIME DEFAULT NULL,
  `converted_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `docs_complete_notified_at` DATETIME DEFAULT NULL,
  `submitted_at` DATETIME DEFAULT NULL,
  `notes` TEXT DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_funding_public_token` (`public_token`),
  KEY `idx_funding_status` (`status`),
  KEY `idx_funding_email` (`email`),
  KEY `idx_funding_client` (`client_id`),
  KEY `idx_funding_created` (`created_at`),
  CONSTRAINT `fk_funding_client`
    FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_funding_converted_client`
    FOREIGN KEY (`converted_prospect_client_id`) REFERENCES `clients`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_funding_converted_by`
    FOREIGN KEY (`converted_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- DOCUMENTS (ID, SSN card, proof of address, funding uploads)
-- ============================================================================
CREATE TABLE IF NOT EXISTS `client_documents` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `client_id` INT UNSIGNED NOT NULL,
  `case_id` INT UNSIGNED DEFAULT NULL,
  `funding_application_id` INT UNSIGNED DEFAULT NULL,
  `doc_type` ENUM(
    'id_front','id_back','ssn_card','proof_of_address','other',
    'funding_drivers_license','funding_corp_statement',
    'funding_bank_m1','funding_bank_m2','funding_bank_m3',
    'funding_bank_m4','funding_bank_m5','funding_bank_m6'
  ) NOT NULL,
  `pipeline_round` VARCHAR(30) DEFAULT NULL COMMENT 'Pipeline stage this document is linked to (e.g. round_1)',
  `file_name` VARCHAR(255) NOT NULL,
  `file_size` INT UNSIGNED NOT NULL,
  `mime_type` VARCHAR(100) NOT NULL,
  `storage_provider` ENUM('local','s3','r2','cdn') NOT NULL DEFAULT 'local',
  `storage_key` VARCHAR(500) NOT NULL,
  `encrypted` TINYINT(1) NOT NULL DEFAULT 1,
  `enc_iv` CHAR(32) DEFAULT NULL COMMENT 'AES-256-GCM IV (16 bytes hex)',
  `enc_tag` CHAR(32) DEFAULT NULL COMMENT 'AES-256-GCM auth tag (16 bytes hex)',
  `review_status` ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  `rejection_reason` TEXT DEFAULT NULL,
  `reviewed_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `uploaded_by_admin_id` INT UNSIGNED DEFAULT NULL COMMENT 'Set when staff uploads docs manually on a case',
  `reviewed_at` DATETIME DEFAULT NULL,
  `uploaded_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_client_docs_client` (`client_id`),
  KEY `idx_client_docs_case` (`case_id`),
  KEY `idx_client_docs_funding` (`funding_application_id`),
  KEY `idx_client_docs_status` (`review_status`),
  KEY `idx_client_docs_type` (`doc_type`),
  KEY `idx_client_docs_uploaded_by` (`uploaded_by_admin_id`),
  CONSTRAINT `fk_client_docs_client` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_client_docs_admin` FOREIGN KEY (`reviewed_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_client_docs_uploaded_by` FOREIGN KEY (`uploaded_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_docs_case` FOREIGN KEY (`case_id`) REFERENCES `credit_repair_cases`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_client_docs_funding` FOREIGN KEY (`funding_application_id`) REFERENCES `funding_applications`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- ONBOARDING TOKENS (magic link sent in welcome email after payment)
-- ============================================================================
CREATE TABLE IF NOT EXISTS `onboarding_tokens` (
  `id`           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `client_id`    INT UNSIGNED NOT NULL,
  `token_hash`   CHAR(64)     NOT NULL UNIQUE COMMENT 'SHA-256 of the raw token',
  `expires_at`   DATETIME     NOT NULL,
  `consumed_at`  DATETIME     DEFAULT NULL,
  `created_at`   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_onboarding_tokens_client`  (`client_id`),
  KEY `idx_onboarding_tokens_expires` (`expires_at`),
  CONSTRAINT `fk_onboarding_tokens_client`
    FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- PREPAID ONBOARD INVITES (staff-minted link for already-paid unknown clients)
-- Applied by: 20260910_130000_prepaid_onboard_invites.sql
-- ============================================================================
CREATE TABLE IF NOT EXISTS `prepaid_onboard_invites` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `token_hash` CHAR(64) NOT NULL COMMENT 'SHA-256 of raw invite token',
  `package_id` INT UNSIGNED NOT NULL,
  `paid_amount_cents` INT UNSIGNED NOT NULL COMMENT 'Already collected offline',
  `paid_label` VARCHAR(200) NOT NULL DEFAULT 'Enrollment (prepaid)',
  `payment_method` ENUM('cash','zelle','venmo','card_offline','other') NOT NULL DEFAULT 'other',
  `payment_note` VARCHAR(500) DEFAULT NULL,
  `remaining_splits_json` JSON DEFAULT NULL
    COMMENT 'Optional pending installments: [{label,amount_cents,due_date,send_payment_link?}]',
  `preferred_language` ENUM('en','es') DEFAULT NULL
    COMMENT 'NULL = client chooses on form',
  `referral_category` ENUM('realtor_broker','one_off','affiliate_partner') DEFAULT NULL,
  `referrer_id` INT UNSIGNED DEFAULT NULL,
  `staff_notes` TEXT DEFAULT NULL,
  `created_by_admin_id` INT UNSIGNED NOT NULL,
  `expires_at` DATETIME NOT NULL,
  `revoked_at` DATETIME DEFAULT NULL,
  `redeemed_at` DATETIME DEFAULT NULL,
  `redeemed_client_id` INT UNSIGNED DEFAULT NULL,
  `redeemed_case_id` INT UNSIGNED DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_prepaid_onboard_token_hash` (`token_hash`),
  KEY `idx_prepaid_onboard_expires` (`expires_at`),
  KEY `idx_prepaid_onboard_creator` (`created_by_admin_id`),
  KEY `idx_prepaid_onboard_redeemed` (`redeemed_at`),
  CONSTRAINT `fk_prepaid_onboard_package`
    FOREIGN KEY (`package_id`) REFERENCES `packages`(`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_prepaid_onboard_creator`
    FOREIGN KEY (`created_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_prepaid_onboard_referrer`
    FOREIGN KEY (`referrer_id`) REFERENCES `referrers`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_prepaid_onboard_client`
    FOREIGN KEY (`redeemed_client_id`) REFERENCES `clients`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_prepaid_onboard_case`
    FOREIGN KEY (`redeemed_case_id`) REFERENCES `credit_repair_cases`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- CONTRACT (signed e-signature record + uploaded PDF if any)
-- ============================================================================
CREATE TABLE IF NOT EXISTS `client_contracts` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `client_id` INT UNSIGNED NOT NULL,
  `version` VARCHAR(20) NOT NULL DEFAULT '1.0',
  `body_html` MEDIUMTEXT NOT NULL,
  `signed_name` VARCHAR(150) DEFAULT NULL,
  `signed_ip` VARCHAR(45) DEFAULT NULL,
  `signed_at` DATETIME DEFAULT NULL,
  `signature_data_url` MEDIUMTEXT DEFAULT NULL,
  `pdf_storage_key` VARCHAR(500) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_client_contracts_client` (`client_id`),
  CONSTRAINT `fk_client_contracts_client` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- MONTHLY ROUND REPORTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS `client_round_reports` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `client_id` INT UNSIGNED NOT NULL,
  `case_id` INT UNSIGNED DEFAULT NULL,
  `round_number` TINYINT UNSIGNED NOT NULL,
  `score_before` SMALLINT UNSIGNED DEFAULT NULL,
  `score_after` SMALLINT UNSIGNED DEFAULT NULL,
  `items_removed` INT UNSIGNED NOT NULL DEFAULT 0,
  `items_disputed` INT UNSIGNED DEFAULT NULL COMMENT 'From the dispute log; NULL = not recorded',
  `before_report_date` VARCHAR(20) DEFAULT NULL COMMENT 'Report Date of the Before pull (never the filename)',
  `after_report_date` VARCHAR(20) DEFAULT NULL COMMENT 'Report Date of the After pull',
  `before_file_hash` CHAR(64) DEFAULT NULL,
  `after_file_hash` CHAR(64) DEFAULT NULL,
  `engine_json` JSON DEFAULT NULL COMMENT 'Engine write-back: per-bureau diff, attribution, flags, File Strength components',
  `summary_md` MEDIUMTEXT DEFAULT NULL,
  `bureau_scores_json` JSON DEFAULT NULL,
  `wins_json` JSON DEFAULT NULL COMMENT 'removed items table rows',
  `targets_json` JSON DEFAULT NULL COMMENT 'round targets still on report',
  `alerts_json` JSON DEFAULT NULL COMMENT 'Progress QA alerts: PII / closed still reporting / hard inquiries',
  `utilization_json` JSON DEFAULT NULL,
  `action_plan_json` JSON DEFAULT NULL,
  `file_strength_score` TINYINT UNSIGNED DEFAULT NULL,
  `wizard_session_id` INT UNSIGNED DEFAULT NULL,
  `report_locale` ENUM('en','es') NOT NULL DEFAULT 'en',
  `pdf_storage_key` VARCHAR(500) DEFAULT NULL,
  `pdf_file_name` VARCHAR(255) DEFAULT NULL,
  `pdf_storage_provider` ENUM('local','cdn') DEFAULT 'cdn',
  `pdf_encrypted` TINYINT(1) NOT NULL DEFAULT 0,
  `pdf_enc_iv` CHAR(32) DEFAULT NULL COMMENT 'AES-256-GCM IV (16 bytes hex)',
  `pdf_enc_tag` CHAR(32) DEFAULT NULL COMMENT 'AES-256-GCM auth tag (16 bytes hex)',
  `pdf_uploaded_at` DATETIME DEFAULT NULL,
  `created_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `delivered_via_sms` TINYINT(1) NOT NULL DEFAULT 0,
  `delivered_via_email` TINYINT(1) NOT NULL DEFAULT 0,
  `delivery_status` VARCHAR(20) DEFAULT NULL COMMENT 'v1.1: pending_approval | needs_review | sending | sent | silent; NULL = legacy (sent at publish)',
  `self_check_json` JSON DEFAULT NULL COMMENT 'v1.1 §9 checks: [{key, pass (null = n/a), detail}]',
  `delivery_options_json` JSON DEFAULT NULL COMMENT 'Publish-time choices replayed on approval: notify_client, notify_partners',
  `approved_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `approved_at` DATETIME DEFAULT NULL,
  `delivery_result_json` JSON DEFAULT NULL COMMENT 'What approval sent: client_notify, partners_emailed, override reason',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_client_round` (`client_id`,`round_number`),
  KEY `idx_round_reports_client` (`client_id`),
  CONSTRAINT `fk_round_reports_client` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_round_reports_admin` FOREIGN KEY (`created_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_reports_case` FOREIGN KEY (`case_id`) REFERENCES `credit_repair_cases`(`id`) ON DELETE SET NULL,
  KEY `idx_crr_delivery_status` (`delivery_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- ROUND REPORT PDFs (multiple attachments per round)
-- ============================================================================
CREATE TABLE IF NOT EXISTS `round_report_pdfs` (
  `id`                  INT UNSIGNED        NOT NULL AUTO_INCREMENT,
  `client_id`           INT UNSIGNED        NOT NULL,
  `round_number`        TINYINT UNSIGNED    NOT NULL,
  `round_report_id`     INT UNSIGNED        DEFAULT NULL,
  `file_name`           VARCHAR(255)        NOT NULL,
  `storage_key`         VARCHAR(500)        NOT NULL,
  `storage_provider`    ENUM('local','cdn') NOT NULL DEFAULT 'cdn',
  `encrypted`           TINYINT(1)          NOT NULL DEFAULT 0,
  `enc_iv`              CHAR(32)            DEFAULT NULL,
  `enc_tag`             CHAR(32)            DEFAULT NULL,
  `uploaded_by_admin_id` INT UNSIGNED       DEFAULT NULL,
  `uploaded_at`         DATETIME            NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_rrp_client_round` (`client_id`, `round_number`),
  INDEX `idx_rrp_round_report` (`round_report_id`),
  CONSTRAINT `fk_rrp_client` FOREIGN KEY (`client_id`)
    REFERENCES `clients` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Short-lived multi-use tokens for secure Round PDF download (email/SMS).
CREATE TABLE IF NOT EXISTS `round_report_download_tokens` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `token_hash` CHAR(64) NOT NULL,
  `pdf_id` INT UNSIGNED NOT NULL,
  `client_id` INT UNSIGNED NOT NULL,
  `expires_at` DATETIME NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `last_used_at` DATETIME DEFAULT NULL,
  `use_count` INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_rrdt_token_hash` (`token_hash`),
  KEY `idx_rrdt_expires` (`expires_at`),
  KEY `idx_rrdt_pdf` (`pdf_id`),
  KEY `idx_rrdt_client` (`client_id`),
  CONSTRAINT `fk_rrdt_pdf` FOREIGN KEY (`pdf_id`)
    REFERENCES `round_report_pdfs` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_rrdt_client` FOREIGN KEY (`client_id`)
    REFERENCES `clients` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ============================================================================
-- OFG PROGRESS REPORT WIZARD
-- ============================================================================
CREATE TABLE IF NOT EXISTS `report_wizard_sessions` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `case_id` INT UNSIGNED NOT NULL,
  `client_id` INT UNSIGNED NOT NULL,
  `round_number` TINYINT UNSIGNED NOT NULL,
  `status` ENUM('draft','extracting','review','generating','published','failed') NOT NULL DEFAULT 'draft',
  `before_pdf_id` INT UNSIGNED DEFAULT NULL,
  `before_source` ENUM('upload','prior_round','enrollment') NOT NULL DEFAULT 'upload' COMMENT 'How before PDF was obtained for this session',
  `before_reused_from_session_id` INT UNSIGNED DEFAULT NULL COMMENT 'Published session whose after PDF was reused as before',
  `after_pdf_id` INT UNSIGNED DEFAULT NULL,
  `options_json` JSON DEFAULT NULL,
  `extracted_json` JSON DEFAULT NULL,
  `reviewed_json` JSON DEFAULT NULL,
  `extraction_meta` JSON DEFAULT NULL,
  `output_pdf_id` INT UNSIGNED DEFAULT NULL,
  `round_report_id` INT UNSIGNED DEFAULT NULL,
  `created_by_admin_id` INT UNSIGNED NOT NULL,
  `compliance_acknowledged_at` DATETIME DEFAULT NULL,
  `published_at` DATETIME DEFAULT NULL,
  `error_message` TEXT DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_rws_case` (`case_id`),
  KEY `idx_rws_client` (`client_id`),
  KEY `idx_rws_status` (`status`),
  KEY `idx_rws_before_reused` (`before_reused_from_session_id`),
  CONSTRAINT `fk_rws_case` FOREIGN KEY (`case_id`) REFERENCES `credit_repair_cases`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_rws_client` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_rws_admin` FOREIGN KEY (`created_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `round_report_source_pdfs` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `session_id` INT UNSIGNED NOT NULL,
  `role` ENUM('before','after') NOT NULL,
  `file_name` VARCHAR(255) NOT NULL,
  `storage_key` VARCHAR(500) NOT NULL,
  `storage_provider` ENUM('local','cdn') NOT NULL DEFAULT 'cdn',
  `encrypted` TINYINT(1) NOT NULL DEFAULT 1,
  `enc_iv` CHAR(32) NOT NULL,
  `enc_tag` CHAR(32) NOT NULL,
  `uploaded_by_admin_id` INT UNSIGNED NOT NULL,
  `uploaded_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_rrsp_session` (`session_id`),
  CONSTRAINT `fk_rrsp_session` FOREIGN KEY (`session_id`) REFERENCES `report_wizard_sessions`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Staged Before PDFs (sequential upload — Vercel ~4.5 MB body limit)
CREATE TABLE IF NOT EXISTS `report_wizard_staged_pdfs` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `case_id` INT UNSIGNED NOT NULL,
  `client_id` INT UNSIGNED NOT NULL,
  `file_name` VARCHAR(255) NOT NULL,
  `storage_key` VARCHAR(500) NOT NULL,
  `storage_provider` ENUM('local','cdn') NOT NULL DEFAULT 'cdn',
  `encrypted` TINYINT(1) NOT NULL DEFAULT 1,
  `enc_iv` CHAR(32) NOT NULL,
  `enc_tag` CHAR(32) NOT NULL,
  `byte_size` INT UNSIGNED NOT NULL,
  `uploaded_by_admin_id` INT UNSIGNED NOT NULL,
  `consumed_at` DATETIME DEFAULT NULL,
  `expires_at` DATETIME NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_rwsp_case` (`case_id`),
  KEY `idx_rwsp_admin` (`uploaded_by_admin_id`),
  KEY `idx_rwsp_expires` (`expires_at`),
  CONSTRAINT `fk_rwsp_case` FOREIGN KEY (`case_id`) REFERENCES `credit_repair_cases`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_rwsp_client` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_rwsp_admin` FOREIGN KEY (`uploaded_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- PIPELINE STAGE HISTORY (audit)
-- ============================================================================
CREATE TABLE IF NOT EXISTS `client_pipeline_history` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `client_id` INT UNSIGNED NOT NULL,
  `from_stage` VARCHAR(50) DEFAULT NULL,
  `to_stage` VARCHAR(50) NOT NULL,
  `changed_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `notes` TEXT DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_pipeline_history_client` (`client_id`),
  KEY `idx_pipeline_history_created` (`created_at`),
  CONSTRAINT `fk_pipeline_history_client` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_pipeline_history_admin` FOREIGN KEY (`changed_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- CRC SYNC LOG (Credit Repair Cloud integration audit trail)
-- ============================================================================
CREATE TABLE IF NOT EXISTS `crc_sync_log` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `client_id` INT UNSIGNED NOT NULL,
  `action` ENUM('push_create','push_update','pull','webhook_stage_update') NOT NULL,
  `crc_client_id` VARCHAR(64) DEFAULT NULL,
  `pipeline_stage` VARCHAR(50) DEFAULT NULL,
  `status` ENUM('success','error') NOT NULL DEFAULT 'success',
  `error_message` TEXT DEFAULT NULL,
  `payload` JSON DEFAULT NULL COMMENT 'Request/response payload for debugging',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_crc_sync_client` (`client_id`),
  KEY `idx_crc_sync_action` (`action`),
  KEY `idx_crc_sync_created` (`created_at`),
  CONSTRAINT `fk_crc_sync_client` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- CONVERSATIONS (Twilio SMS / Calls + Email) — Contact Hub
-- ============================================================================
CREATE TABLE IF NOT EXISTS `admin_phone_numbers` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `e164` VARCHAR(20) NOT NULL COMMENT 'E.164 e.g. +19497734127',
  `friendly_name` VARCHAR(120) DEFAULT NULL,
  `twilio_sid` VARCHAR(64) DEFAULT NULL,
  `assigned_admin_id` INT UNSIGNED DEFAULT NULL,
  `capabilities_json` JSON DEFAULT NULL COMMENT '{"sms":true,"mms":true,"voice":true}',
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `group_texting_enabled` TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Twilio Conversations autocreation on for group MMS',
  `group_texting_address_sid` VARCHAR(64) DEFAULT NULL COMMENT 'Twilio Conversations Address Configuration SID (IG...)',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_admin_phone_e164` (`e164`),
  KEY `idx_admin_phone_assigned` (`assigned_admin_id`),
  CONSTRAINT `fk_admin_phone_admin` FOREIGN KEY (`assigned_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- CRM Contacts (address book; convert → clients prospect). Soft-delete + convert archive.
-- Applied by: 20260915_181500_crm_contacts.sql
CREATE TABLE IF NOT EXISTS `contacts` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `first_name` VARCHAR(100) NOT NULL,
  `last_name` VARCHAR(100) NOT NULL,
  `email` VARCHAR(255) DEFAULT NULL,
  `phone` VARCHAR(20) DEFAULT NULL,
  `address_line1` VARCHAR(255) DEFAULT NULL,
  `address_line2` VARCHAR(255) DEFAULT NULL,
  `city` VARCHAR(100) DEFAULT NULL,
  `state` VARCHAR(50) DEFAULT NULL,
  `zip` VARCHAR(20) DEFAULT NULL,
  `preferred_language` ENUM('en','es') NOT NULL DEFAULT 'en',
  `admin_notes` TEXT DEFAULT NULL,
  `assigned_admin_id` INT UNSIGNED DEFAULT NULL,
  `created_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `converted_client_id` INT UNSIGNED DEFAULT NULL
    COMMENT 'Set when contact is added to pipeline as a prospect client',
  `converted_at` DATETIME DEFAULT NULL,
  `deleted_at` DATETIME DEFAULT NULL
    COMMENT 'Soft-delete; row kept for conversation history',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_contacts_email` (`email`),
  KEY `idx_contacts_phone` (`phone`),
  KEY `idx_contacts_deleted` (`deleted_at`),
  KEY `idx_contacts_converted` (`converted_client_id`),
  KEY `idx_contacts_created` (`created_at`),
  KEY `idx_contacts_assigned` (`assigned_admin_id`),
  CONSTRAINT `fk_contacts_assigned_admin`
    FOREIGN KEY (`assigned_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_contacts_created_by`
    FOREIGN KEY (`created_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_contacts_converted_client`
    FOREIGN KEY (`converted_client_id`) REFERENCES `clients`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `conversation_unknown_contacts` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `phone_e164` VARCHAR(20) DEFAULT NULL,
  `email` VARCHAR(255) DEFAULT NULL,
  `display_name` VARCHAR(200) DEFAULT NULL,
  `ofg_number_id` INT UNSIGNED DEFAULT NULL,
  `status` ENUM('open','linked','dismissed') NOT NULL DEFAULT 'open',
  `linked_client_id` INT UNSIGNED DEFAULT NULL,
  `last_message_at` DATETIME DEFAULT NULL,
  `last_message_preview` VARCHAR(500) DEFAULT NULL,
  `unread_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `social_platform` ENUM('messenger','instagram') DEFAULT NULL COMMENT 'Set for Facebook / Instagram senders (no phone)',
  `social_user_id` VARCHAR(64) DEFAULT NULL COMMENT 'Page-scoped id (PSID) or Instagram-scoped id (IGSID)',
  `social_page_id` VARCHAR(64) DEFAULT NULL COMMENT 'Facebook Page / Instagram account that received the DM',
  `social_username` VARCHAR(100) DEFAULT NULL,
  `social_last_inbound_at` DATETIME DEFAULT NULL COMMENT 'Meta reply window: 24h standard, 7 days with HUMAN_AGENT tag',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_unknown_social_identity` (`social_platform`, `social_user_id`),
  KEY `idx_unknown_phone` (`phone_e164`),
  KEY `idx_unknown_status` (`status`),
  KEY `idx_unknown_number` (`ofg_number_id`),
  CONSTRAINT `fk_unknown_ofg_number` FOREIGN KEY (`ofg_number_id`) REFERENCES `admin_phone_numbers`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_unknown_linked_client` FOREIGN KEY (`linked_client_id`) REFERENCES `clients`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `conversations` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `client_id` INT UNSIGNED DEFAULT NULL,
  `channel` ENUM('sms','call','email','internal','whatsapp','messenger','instagram') NOT NULL DEFAULT 'sms',
  `last_message_at` DATETIME DEFAULT NULL,
  `last_message_preview` VARCHAR(500) DEFAULT NULL,
  `unread_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `assigned_admin_id` INT UNSIGNED DEFAULT NULL,
  `ofg_number_id` INT UNSIGNED DEFAULT NULL,
  `unknown_contact_id` INT UNSIGNED DEFAULT NULL,
  `contact_id` INT UNSIGNED DEFAULT NULL
    COMMENT 'CRM contacts.id when thread is tied to a saved contact (not client/unknown)',
  `status` ENUM('open','snoozed','closed','archived') NOT NULL DEFAULT 'open',
  `is_group` TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Group MMS thread (no single client/contact)',
  `twilio_conversation_sid` VARCHAR(64) DEFAULT NULL COMMENT 'Twilio Conversations CH... for group threads',
  `group_name` VARCHAR(200) DEFAULT NULL,
  `group_origin` ENUM('staff','phone') DEFAULT NULL COMMENT 'staff = created in OFG; phone = someone texted a group that includes our line',
  `group_parent_conversation_id` INT UNSIGNED DEFAULT NULL COMMENT 'Earlier group this one continues (members changed on the phone side)',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_conversations_twilio_sid` (`twilio_conversation_sid`),
  KEY `idx_conversations_group` (`is_group`, `ofg_number_id`, `status`),
  KEY `idx_conversations_client` (`client_id`),
  KEY `idx_conversations_assigned` (`assigned_admin_id`),
  KEY `idx_conversations_status` (`status`),
  KEY `idx_conversations_ofg_number` (`ofg_number_id`),
  KEY `idx_conversations_unknown` (`unknown_contact_id`),
  KEY `idx_conversations_contact` (`contact_id`),
  CONSTRAINT `fk_conversations_client` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_conversations_admin` FOREIGN KEY (`assigned_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_conversations_ofg_number` FOREIGN KEY (`ofg_number_id`) REFERENCES `admin_phone_numbers`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_conversations_unknown` FOREIGN KEY (`unknown_contact_id`) REFERENCES `conversation_unknown_contacts`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_conversations_contact` FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `conversation_messages` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `conversation_id` INT UNSIGNED NOT NULL,
  `direction` ENUM('inbound','outbound','internal','system') NOT NULL,
  `channel` ENUM('sms','call','email','internal','whatsapp','messenger','instagram') NOT NULL DEFAULT 'sms',
  `body` MEDIUMTEXT DEFAULT NULL,
  `media_url` VARCHAR(1000) DEFAULT NULL,
  `media_content_type` VARCHAR(120) DEFAULT NULL,
  `from_address` VARCHAR(255) DEFAULT NULL,
  `to_address` VARCHAR(255) DEFAULT NULL,
  `provider_message_id` VARCHAR(255) DEFAULT NULL,
  `provider_status` VARCHAR(50) DEFAULT NULL,
  `call_duration_sec` INT UNSIGNED DEFAULT NULL,
  `recording_url` VARCHAR(500) DEFAULT NULL,
  `sent_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `error_message` TEXT DEFAULT NULL,
  `metadata_json` JSON DEFAULT NULL,
  `call_insights_status` ENUM('pending','processing','ready','failed','skipped') DEFAULT NULL,
  `call_transcript` MEDIUMTEXT DEFAULT NULL,
  `call_insights_json` JSON DEFAULT NULL,
  `call_insights_error` VARCHAR(500) DEFAULT NULL,
  `call_insights_updated_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_messages_conversation` (`conversation_id`),
  KEY `idx_messages_created` (`created_at`),
  KEY `idx_messages_provider` (`provider_message_id`),
  KEY `idx_messages_call_insights` (`channel`, `call_insights_status`),
  CONSTRAINT `fk_messages_conversation` FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_messages_admin` FOREIGN KEY (`sent_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Group texting (Twilio Conversations group MMS)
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

-- Three-way calls (Twilio Conference, created on "Add caller")
CREATE TABLE IF NOT EXISTS `voice_three_way_sessions` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `conference_name` VARCHAR(80) NOT NULL,
  `conference_sid` VARCHAR(64) DEFAULT NULL,
  `direction` ENUM('inbound','outbound') NOT NULL,
  `staff_call_sid` VARCHAR(64) NOT NULL COMMENT 'Browser softphone leg',
  `customer_call_sid` VARCHAR(64) NOT NULL COMMENT 'Client PSTN leg',
  `log_call_sid` VARCHAR(64) DEFAULT NULL COMMENT 'CallSid of the existing conversation call row',
  `admin_id` INT UNSIGNED NOT NULL,
  `from_e164` VARCHAR(20) NOT NULL COMMENT 'OFG line used as caller ID',
  `third_party_label` VARCHAR(80) DEFAULT NULL,
  `third_party_number` VARCHAR(20) NOT NULL,
  `third_party_call_sid` VARCHAR(64) DEFAULT NULL,
  `status` ENUM('moving','active','ended','failed') NOT NULL DEFAULT 'moving',
  `error_message` VARCHAR(500) DEFAULT NULL,
  `recording_message_id` INT UNSIGNED DEFAULT NULL COMMENT 'conversation_messages row for the conference recording',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_3way_conference` (`conference_name`),
  KEY `idx_3way_staff_call` (`staff_call_sid`),
  KEY `idx_3way_customer_call` (`customer_call_sid`),
  KEY `idx_3way_conference_sid` (`conference_sid`),
  CONSTRAINT `fk_3way_admin` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `mms_media` (
  `id` CHAR(36) NOT NULL,
  `content_type` VARCHAR(120) NOT NULL,
  `filename` VARCHAR(255) DEFAULT NULL,
  `data` MEDIUMBLOB NOT NULL,
  `cdn_url` VARCHAR(1000) DEFAULT NULL,
  `created_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `expires_at` DATETIME NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_mms_media_expires` (`expires_at`),
  CONSTRAINT `fk_mms_media_admin` FOREIGN KEY (`created_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- SUPPORT TICKETS (Optibot escalation)
-- ============================================================================
CREATE TABLE IF NOT EXISTS `support_tickets` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `client_id` INT UNSIGNED NOT NULL,
  `subject` VARCHAR(255) NOT NULL,
  `body` MEDIUMTEXT NOT NULL,
  `category` ENUM('billing','documents','process','technical','other') NOT NULL DEFAULT 'other',
  `priority` ENUM('low','normal','high','urgent') NOT NULL DEFAULT 'normal',
  `status` ENUM('open','in_progress','waiting_client','resolved','closed') NOT NULL DEFAULT 'open',
  `assigned_admin_id` INT UNSIGNED DEFAULT NULL,
  `resolved_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_tickets_client` (`client_id`),
  KEY `idx_tickets_status` (`status`),
  KEY `idx_tickets_assigned` (`assigned_admin_id`),
  CONSTRAINT `fk_tickets_client` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_tickets_admin` FOREIGN KEY (`assigned_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `support_ticket_replies` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `ticket_id` INT UNSIGNED NOT NULL,
  `author_type` ENUM('client','admin','system') NOT NULL,
  `author_client_id` INT UNSIGNED DEFAULT NULL,
  `author_admin_id` INT UNSIGNED DEFAULT NULL,
  `body` MEDIUMTEXT NOT NULL,
  `is_internal_note` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_ticket_replies_ticket` (`ticket_id`),
  CONSTRAINT `fk_ticket_replies_ticket` FOREIGN KEY (`ticket_id`) REFERENCES `support_tickets`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- SUPPORT FAQ — admin-managed FAQ items shown on client support page
-- ============================================================================
CREATE TABLE IF NOT EXISTS `support_faq` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `question` VARCHAR(512) NOT NULL,
  `answer` MEDIUMTEXT NOT NULL,
  `category` ENUM('billing','documents','process','technical','general') NOT NULL DEFAULT 'general',
  `sort_order` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_faq_active_order` (`is_active`, `sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- AI CHAT (Optibot) — conversation history
-- ============================================================================
CREATE TABLE IF NOT EXISTS `ai_chat_sessions` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `client_id` INT UNSIGNED NOT NULL,
  `title` VARCHAR(255) DEFAULT NULL,
  `language` ENUM('en','es') NOT NULL DEFAULT 'en',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_ai_sessions_client` (`client_id`),
  CONSTRAINT `fk_ai_sessions_client` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ai_chat_messages` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `session_id` INT UNSIGNED NOT NULL,
  `role` ENUM('user','assistant','system') NOT NULL,
  `content` MEDIUMTEXT NOT NULL,
  `tokens_used` INT UNSIGNED DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_ai_messages_session` (`session_id`),
  CONSTRAINT `fk_ai_messages_session` FOREIGN KEY (`session_id`) REFERENCES `ai_chat_sessions`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- EDUCATIONAL VIDEOS
-- ============================================================================
CREATE TABLE IF NOT EXISTS `educational_videos` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `title` VARCHAR(255) NOT NULL,
  `content_type` ENUM('video','pdf','image','article') NOT NULL DEFAULT 'video',
  `description` TEXT DEFAULT NULL,
  `video_url` VARCHAR(500) DEFAULT NULL,
  `file_url` VARCHAR(500) DEFAULT NULL COMMENT 'CDN URL for uploaded file (pdf, image, video)',
  `thumbnail_url` VARCHAR(500) DEFAULT NULL,
  `duration_seconds` INT UNSIGNED DEFAULT NULL,
  `category` VARCHAR(100) DEFAULT NULL,
  `language` ENUM('en','es') NOT NULL DEFAULT 'en',
  `is_published` TINYINT(1) NOT NULL DEFAULT 1,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_videos_published` (`is_published`),
  KEY `idx_videos_category` (`category`),
  KEY `idx_videos_content_type` (`content_type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- SMS / EMAIL TEMPLATES (admin-editable)
-- ============================================================================
CREATE TABLE IF NOT EXISTS `communication_templates` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `slug` VARCHAR(100) NOT NULL UNIQUE,
  `name` VARCHAR(150) NOT NULL,
  `channel` ENUM('email','sms') NOT NULL,
  `subject` VARCHAR(255) DEFAULT NULL,
  `body` MEDIUMTEXT NOT NULL,
  `variables_json` JSON DEFAULT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_templates_channel` (`channel`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Conversation hub reply templates (composer / Contact Hub)
CREATE TABLE IF NOT EXISTS `conversation_templates` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(150) NOT NULL,
  `channel` ENUM('sms','email','internal') NOT NULL DEFAULT 'sms',
  `subject` VARCHAR(255) DEFAULT NULL,
  `body` MEDIUMTEXT NOT NULL,
  `variables_json` JSON DEFAULT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_conv_tmpl_channel_active` (`channel`, `is_active`),
  KEY `idx_conv_tmpl_sort` (`sort_order`, `id`),
  CONSTRAINT `fk_conv_tmpl_admin` FOREIGN KEY (`created_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `communication_templates` (`slug`,`name`,`channel`,`subject`,`body`,`variables_json`) VALUES
  ('welcome_email','Welcome Email','email','Welcome to Optimum Credit, {{first_name}}!','<h1>Welcome {{first_name}}</h1><p>Your {{package_name}} package is confirmed. Click <a href="{{onboarding_link}}">here</a> to upload your documents.</p>', JSON_ARRAY('first_name','package_name','onboarding_link')),
  ('sms_day1','New Client SMS Day 1','sms',NULL,'Hi {{first_name}}, welcome to Optimum Credit! Please upload your documents to get started: {{onboarding_link}}', JSON_ARRAY('first_name','onboarding_link')),
  ('sms_day2','New Client SMS Day 2','sms',NULL,'Reminder: We are waiting for your documents. Only takes a few minutes: {{onboarding_link}}', JSON_ARRAY('onboarding_link')),
  ('sms_day3','New Client SMS Day 3','sms',NULL,'Final reminder: Please upload your documents today so we can begin: {{onboarding_link}}', JSON_ARRAY('onboarding_link')),
  ('sms_round_complete','Round Complete SMS','sms',NULL,'{{first_name}}, your Round {{round_number}} report is ready! View progress: {{report_link}}', JSON_ARRAY('first_name','round_number','report_link')),
  ('sms_doc_rejected','Doc Rejected SMS','sms',NULL,'{{first_name}}, your document was rejected: {{reason}}. Please re-upload: {{onboarding_link}}', JSON_ARRAY('first_name','reason','onboarding_link')),
  ('email_round_complete','Round Complete Email','email','Your Round {{round_number}} report is ready','<h1>Round {{round_number}} Complete</h1><p>{{first_name}}, see your latest progress in your client portal.</p>', JSON_ARRAY('first_name','round_number')),
  -- Flow templates (EN) — seeded by 20260506_000000_reminder_flows.sql
  ('flow_new_client_day1','[Flow] New Client — Day 1 Welcome','email','Welcome to Optimum Credit, {{first_name}}! Upload your documents to start.','',JSON_ARRAY('first_name','portal_url')),
  ('flow_new_client_day2','[Flow] New Client — Day 2 Reminder','email','Reminder: We are waiting for your documents, {{first_name}}','',JSON_ARRAY('first_name','portal_url')),
  ('flow_new_client_day3','[Flow] New Client — Day 3 Final Reminder','email','Final reminder: Please upload your documents today, {{first_name}}','',JSON_ARRAY('first_name','portal_url')),
  ('flow_round_1_complete','[Flow] Round 1 Progress Report','email','Your Round 1 progress report is ready, {{first_name}}','',JSON_ARRAY('first_name','portal_url','items_removed','score_change')),
  ('flow_round_2_complete','[Flow] Round 2 Progress Report','email','Your Round 2 progress report is ready, {{first_name}}','',JSON_ARRAY('first_name','portal_url','items_removed','score_change')),
  ('flow_round_3_complete','[Flow] Round 3 Progress Report','email','Your Round 3 progress report is ready, {{first_name}}','',JSON_ARRAY('first_name','portal_url','items_removed','score_change')),
  ('flow_round_4_complete','[Flow] Round 4 Progress Report','email','Your Round 4 progress report is ready, {{first_name}}','',JSON_ARRAY('first_name','portal_url','items_removed','score_change')),
  ('flow_round_5_complete','[Flow] Round 5 Final Report','email','Your final progress report is ready, {{first_name}}!','',JSON_ARRAY('first_name','portal_url','items_removed','score_change')),
  ('flow_round_extended_complete','[Flow] Round 6+ Progress Report','email','Your Round {{round_number}} progress report is ready, {{first_name}}','',JSON_ARRAY('first_name','portal_url','items_removed','score_change','round_number')),
  ('flow_completed','[Flow] Graduating Client — Credit File Clean','email','Congratulations — Your Credit File Is Clean!','',JSON_ARRAY('first_name','portal_url')),
  -- Flow templates (ES) — seeded by 20260520_000000_reminder_flow_spanish_templates.sql
  ('flow_new_client_day1_es','[Flow] Nuevo Cliente — Día 1 Bienvenida (ES)','email','¡Bienvenido a Optimum Credit, {{first_name}}! Sube tus documentos para comenzar.','',JSON_ARRAY('first_name','portal_url')),
  ('flow_new_client_day2_es','[Flow] Nuevo Cliente — Día 2 Recordatorio (ES)','email','Recordatorio: Estamos esperando tus documentos, {{first_name}}','',JSON_ARRAY('first_name','portal_url')),
  ('flow_new_client_day3_es','[Flow] Nuevo Cliente — Día 3 Recordatorio Final (ES)','email','Recordatorio final: Por favor sube tus documentos hoy, {{first_name}}','',JSON_ARRAY('first_name','portal_url')),
  ('flow_round_1_complete_es','[Flow] Informe de Progreso Ronda 1 (ES)','email','Tu informe de progreso de la Ronda 1 está listo, {{first_name}}','',JSON_ARRAY('first_name','portal_url','items_removed','score_change')),
  ('flow_round_2_complete_es','[Flow] Informe de Progreso Ronda 2 (ES)','email','Tu informe de progreso de la Ronda 2 está listo, {{first_name}}','',JSON_ARRAY('first_name','portal_url','items_removed','score_change')),
  ('flow_round_3_complete_es','[Flow] Informe de Progreso Ronda 3 (ES)','email','Tu informe de progreso de la Ronda 3 está listo, {{first_name}}','',JSON_ARRAY('first_name','portal_url','items_removed','score_change')),
  ('flow_round_4_complete_es','[Flow] Informe de Progreso Ronda 4 (ES)','email','Tu informe de progreso de la Ronda 4 está listo, {{first_name}}','',JSON_ARRAY('first_name','portal_url','items_removed','score_change')),
  ('flow_round_5_complete_es','[Flow] Informe Final Ronda 5 (ES)','email','¡Tu informe final de progreso está listo, {{first_name}}!','',JSON_ARRAY('first_name','portal_url','items_removed','score_change')),
  ('flow_round_extended_complete_es','[Flow] Informe de Progreso Ronda 6+ (ES)','email','Tu informe de progreso de la Ronda {{round_number}} está listo, {{first_name}}','',JSON_ARRAY('first_name','portal_url','items_removed','score_change','round_number')),
  ('flow_completed_es','[Flow] Cliente graduado — Archivo limpio (ES)','email','¡Felicidades — Su archivo de crédito está limpio!','',JSON_ARRAY('first_name','portal_url'))
ON DUPLICATE KEY UPDATE `name`=VALUES(`name`), `subject`=VALUES(`subject`);

-- ============================================================================
-- NOTIFICATIONS QUEUE (scheduled SMS/Email automations)
-- ============================================================================
CREATE TABLE IF NOT EXISTS `notification_queue` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `client_id` INT UNSIGNED DEFAULT NULL,
  `admin_id` INT UNSIGNED DEFAULT NULL,
  `channel` ENUM('email','sms','push','in_app') NOT NULL,
  `template_slug` VARCHAR(100) DEFAULT NULL,
  `to_address` VARCHAR(255) NOT NULL,
  `subject` VARCHAR(255) DEFAULT NULL,
  `body` MEDIUMTEXT DEFAULT NULL,
  `payload_json` JSON DEFAULT NULL,
  `scheduled_for` DATETIME NOT NULL,
  `sent_at` DATETIME DEFAULT NULL,
  `status` ENUM('pending','processing','sent','failed','cancelled') NOT NULL DEFAULT 'pending',
  `attempts` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `error_message` TEXT DEFAULT NULL,
  `provider_message_id` VARCHAR(255) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_notif_status_scheduled` (`status`,`scheduled_for`),
  KEY `idx_notif_client` (`client_id`),
  CONSTRAINT `fk_notif_client` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_notif_admin` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- ADMIN IN-APP NOTIFICATIONS (profile bell)
-- ============================================================================
-- Opt-in outbound send log (progress reports, staff emails) for Admin Ask MCP
CREATE TABLE IF NOT EXISTS `outbound_message_log` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `channel` ENUM('sms','email','whatsapp') NOT NULL,
  `recipient_type` ENUM('client','partner','admin','contact','other') NOT NULL DEFAULT 'client',
  `kind` VARCHAR(64) NOT NULL COMMENT 'e.g. round_report, staff_email',
  `client_id` INT UNSIGNED DEFAULT NULL,
  `case_id` INT UNSIGNED DEFAULT NULL,
  `round_number` TINYINT UNSIGNED DEFAULT NULL,
  `to_address` VARCHAR(255) NOT NULL,
  `from_address` VARCHAR(255) DEFAULT NULL,
  `subject` VARCHAR(255) DEFAULT NULL,
  `body_preview` VARCHAR(1000) DEFAULT NULL,
  `provider_message_id` VARCHAR(255) DEFAULT NULL,
  `status` VARCHAR(30) NOT NULL DEFAULT 'sent' COMMENT 'sent | failed (SMS delivery status lives on conversation_messages)',
  `error_message` VARCHAR(500) DEFAULT NULL,
  `conversation_message_id` INT UNSIGNED DEFAULT NULL COMMENT 'SMS: thread row carrying live delivery status',
  `sent_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_outbound_log_created` (`created_at`),
  KEY `idx_outbound_log_client_kind` (`client_id`, `kind`, `round_number`),
  KEY `idx_outbound_log_channel` (`channel`, `created_at`),
  CONSTRAINT `fk_outbound_log_client` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_outbound_log_case` FOREIGN KEY (`case_id`) REFERENCES `credit_repair_cases`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_outbound_log_admin` FOREIGN KEY (`sent_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `admin_notifications` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `admin_id` INT UNSIGNED NOT NULL,
  `event_key` VARCHAR(64) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `body` TEXT DEFAULT NULL,
  `link_url` VARCHAR(500) DEFAULT NULL,
  `payload_json` JSON DEFAULT NULL,
  `read_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_admin_notif_admin_created` (`admin_id`, `created_at`),
  KEY `idx_admin_notif_admin_unread` (`admin_id`, `read_at`),
  CONSTRAINT `fk_admin_notif_admin`
    FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Extra email recipients for team / inbound-SMS alerts (non-admin mailboxes OK)
CREATE TABLE IF NOT EXISTS `admin_notify_extra_emails` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `email` VARCHAR(255) NOT NULL,
  `label` VARCHAR(100) DEFAULT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `events_json` JSON DEFAULT NULL
    COMMENT 'NULL = all events; else JSON array of AdminNotifyEventKey',
  `created_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_notify_extra_email` (`email`),
  KEY `idx_notify_extra_active` (`is_active`),
  CONSTRAINT `fk_notify_extra_admin`
    FOREIGN KEY (`created_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Admin AI Ask audit (ADMIN_AI_ENABLED)
CREATE TABLE IF NOT EXISTS `admin_ai_audit_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `admin_id` INT UNSIGNED NOT NULL,
  `question` TEXT NOT NULL,
  `context_json` JSON DEFAULT NULL,
  `tools_json` JSON DEFAULT NULL,
  `reply_excerpt` VARCHAR(500) DEFAULT NULL,
  `model` VARCHAR(100) DEFAULT NULL,
  `input_tokens` INT UNSIGNED DEFAULT NULL,
  `output_tokens` INT UNSIGNED DEFAULT NULL,
  `status` ENUM('success', 'failure', 'rate_limited', 'disabled') NOT NULL DEFAULT 'success',
  `error_message` VARCHAR(500) DEFAULT NULL,
  `duration_ms` INT UNSIGNED DEFAULT NULL,
  `ip_address` VARCHAR(45) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_admin_ai_audit_admin_created` (`admin_id`, `created_at`),
  KEY `idx_admin_ai_audit_status_created` (`status`, `created_at`),
  CONSTRAINT `fk_admin_ai_audit_admin`
    FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- MCP OAuth (per-admin Cursor / Claude Desktop consent)
-- ============================================================================
CREATE TABLE IF NOT EXISTS `mcp_oauth_clients` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `client_id` VARCHAR(128) NOT NULL,
  `client_secret_hash` VARCHAR(255) DEFAULT NULL COMMENT 'NULL = public client (PKCE)',
  `client_name` VARCHAR(255) DEFAULT NULL,
  `redirect_uris_json` JSON NOT NULL,
  `grant_types_json` JSON DEFAULT NULL,
  `token_endpoint_auth_method` VARCHAR(64) NOT NULL DEFAULT 'none',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_mcp_oauth_clients_client_id` (`client_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `mcp_oauth_codes` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `code_hash` VARCHAR(64) NOT NULL,
  `client_id` VARCHAR(128) NOT NULL,
  `admin_id` INT UNSIGNED NOT NULL,
  `redirect_uri` VARCHAR(1000) NOT NULL,
  `code_challenge` VARCHAR(128) NOT NULL,
  `code_challenge_method` VARCHAR(16) NOT NULL DEFAULT 'S256',
  `scopes` VARCHAR(255) NOT NULL DEFAULT 'admin_ai.read',
  `resource` VARCHAR(500) DEFAULT NULL,
  `expires_at` DATETIME NOT NULL,
  `consumed_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_mcp_oauth_codes_hash` (`code_hash`),
  KEY `idx_mcp_oauth_codes_admin` (`admin_id`),
  KEY `idx_mcp_oauth_codes_expires` (`expires_at`),
  CONSTRAINT `fk_mcp_oauth_codes_admin` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `mcp_oauth_tokens` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `access_token_hash` VARCHAR(64) NOT NULL,
  `refresh_token_hash` VARCHAR(64) DEFAULT NULL,
  `client_id` VARCHAR(128) NOT NULL,
  `client_name` VARCHAR(255) DEFAULT NULL,
  `admin_id` INT UNSIGNED NOT NULL,
  `scopes` VARCHAR(255) NOT NULL DEFAULT 'admin_ai.read',
  `resource` VARCHAR(500) DEFAULT NULL,
  `access_expires_at` DATETIME NOT NULL,
  `refresh_expires_at` DATETIME DEFAULT NULL,
  `revoked_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `last_used_at` DATETIME DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_mcp_oauth_tokens_access` (`access_token_hash`),
  UNIQUE KEY `uk_mcp_oauth_tokens_refresh` (`refresh_token_hash`),
  KEY `idx_mcp_oauth_tokens_admin` (`admin_id`),
  KEY `idx_mcp_oauth_tokens_revoked` (`revoked_at`),
  CONSTRAINT `fk_mcp_oauth_tokens_admin` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- AUDIT LOGS
-- ============================================================================
CREATE TABLE IF NOT EXISTS `audit_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `actor_type` ENUM('client','admin','system','affiliate') NOT NULL,
  `actor_id` INT UNSIGNED DEFAULT NULL,
  `action` VARCHAR(100) NOT NULL,
  `entity_type` VARCHAR(50) DEFAULT NULL,
  `entity_id` INT UNSIGNED DEFAULT NULL,
  `changes_json` JSON DEFAULT NULL,
  `ip_address` VARCHAR(45) DEFAULT NULL,
  `user_agent` VARCHAR(500) DEFAULT NULL,
  `status` ENUM('success','failure','warning') NOT NULL DEFAULT 'success',
  `error_message` TEXT DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_audit_actor` (`actor_type`,`actor_id`),
  KEY `idx_audit_entity` (`entity_type`,`entity_id`),
  KEY `idx_audit_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- SYSTEM SETTINGS (global key/value config)
-- ============================================================================
CREATE TABLE IF NOT EXISTS `system_settings` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `setting_key` VARCHAR(100) NOT NULL UNIQUE,
  `setting_value` MEDIUMTEXT DEFAULT NULL,
  `description` VARCHAR(500) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `system_settings` (`setting_key`,`setting_value`,`description`) VALUES
  ('contract_template_html','<h1>Optimum Credit Repair Service Agreement</h1><p>This agreement is entered into between Optimum Credit Repair LLC and the undersigned client.</p><p>By signing below, the client authorizes Optimum Credit Repair to act on their behalf for credit disputes...</p>','Default service agreement HTML body'),
  ('company_name','Optimum Credit Repair','Company display name'),
  ('support_email','support@optimumcreditrepair.com','Public-facing support email')
ON DUPLICATE KEY UPDATE `setting_value`=VALUES(`setting_value`);

INSERT INTO `system_settings` (`setting_key`,`setting_value`,`description`) VALUES
  ('voice_voicemail_enabled','1','Org default: enable voicemail on assigned OFG lines when admin has no override'),
  ('voice_voicemail_greeting_text','Hello, you have reached Optimum Credit. We are unable to take your call right now. Please leave a message after the tone.','Default TTS voicemail greeting'),
  ('voice_voicemail_max_seconds','120','Max voicemail recording seconds'),
  ('voice_voicemail_transcribe','1','Request Twilio transcription for voicemails'),
  ('funding_sms_from_phone_number_id','','admin_phone_numbers.id used as From for funding client confirmation SMS'),
  ('signup_notify_sms_from_phone_number_id','','admin_phone_numbers.id used as From for client/referrer activation SMS (prefer Lecca 949-736-5644)'),
  ('client_reminder_sms_enabled','1','Master switch: after reminder-flow emails succeed, also SMS client from signup From (Lecca) when step.also_sms=1')
ON DUPLICATE KEY UPDATE `description`=VALUES(`description`);

-- ============================================================================
-- SECTION LOCKS (toggle admin panel sections on/off from the database)
-- ============================================================================
CREATE TABLE IF NOT EXISTS `section_locks` (
  `id`                   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `section_key`          VARCHAR(50)  NOT NULL UNIQUE
                           COMMENT 'Matches the nav route key, e.g. conversations',
  `label`                VARCHAR(100) NOT NULL
                           COMMENT 'Human-readable section name shown in settings UI',
  `is_locked`            TINYINT(1)   NOT NULL DEFAULT 0,
  `lock_reason`          VARCHAR(255) DEFAULT NULL
                           COMMENT 'Optional message shown to admins when section is locked',
  `updated_by_admin_id`  INT UNSIGNED DEFAULT NULL,
  `updated_at`           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_section_locks_key` (`section_key`),
  CONSTRAINT `fk_section_locks_admin`
    FOREIGN KEY (`updated_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `section_locks` (`section_key`, `label`, `is_locked`, `lock_reason`) VALUES
  ('documents',       'Doc Review',      0, NULL),
  ('conversations',   'Conversations',   1, 'Coming soon — messaging system is under construction.'),
  ('funding',         'Funding',         0, NULL),
  ('tickets',         'Support',         0, NULL),
  ('templates',       'Templates',       0, NULL),
  ('videos',          'Videos',          0, NULL),
  ('reminder-flows',  'Reminder Flows',  0, NULL),
  ('reports',         'Reports',         0, NULL),
  ('people',          'People',          0, NULL),
  ('portal_dashboard', 'Portal — Dashboard',         1, 'Coming soon — client dashboard is under construction.'),
  ('portal_contract',  'Portal — Service Agreement', 1, 'Coming soon — contracts module is under construction.'),
  ('portal_reports',   'Portal — Progress Reports',  1, 'Coming soon — reports are under construction.'),
  ('portal_optibot',   'Portal — Optibot AI',        1, 'Coming soon — AI assistant is under construction.'),
  ('portal_videos',    'Portal — Education',         1, 'Coming soon — education centre is under construction.'),
  ('portal_support',   'Portal — Support',           1, 'Coming soon — support tickets are under construction.'),
  ('portal_profile',   'Portal — My Profile',        1, 'Coming soon — profile page is under construction.'),
  ('affiliates',       'Affiliates',                 0, NULL),
  ('affiliate-portal', 'My Affiliate',               0, NULL),
  ('my_tasks',         'My Tasks (Work Hub)',         0, NULL),
  ('contacts',         'Contacts',                   0, NULL),
  ('event-marketing',  'Event Marketing',            0, NULL)
ON DUPLICATE KEY UPDATE `label` = VALUES(`label`);

-- ============================================================================
-- REMINDER FLOWS (automated email sequences per pipeline trigger)
-- ============================================================================
CREATE TABLE IF NOT EXISTS `reminder_flows` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(200) NOT NULL,
  `description` TEXT DEFAULT NULL,
  `trigger_event` ENUM('payment_confirmed','docs_ready','round_1_complete','round_2_complete','round_3_complete','round_4_complete','round_5_complete','round_extended_complete','completed','payment_due','event_registered') NOT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `required_label_slugs_json` JSON DEFAULT NULL COMMENT 'If set, flow only runs when client has ALL listed label slugs',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_trigger_event` (`trigger_event`),
  INDEX `idx_is_active` (`is_active`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `reminder_flow_steps` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `flow_id` INT UNSIGNED NOT NULL,
  `step_order` INT NOT NULL DEFAULT 0,
  `step_type` ENUM('send_email','internal_alert') NOT NULL DEFAULT 'send_email',
  `delay_days` INT NOT NULL DEFAULT 0,
  `label` VARCHAR(200) DEFAULT NULL,
  `subject` VARCHAR(500) DEFAULT NULL,
  `body` MEDIUMTEXT DEFAULT NULL,
  `template_slug` VARCHAR(100) DEFAULT NULL,
  `also_sms` TINYINT(1) NOT NULL DEFAULT 1 COMMENT 'When 1 and global client_reminder_sms_enabled, SMS after email succeeds',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_rfs_flow` FOREIGN KEY (`flow_id`) REFERENCES `reminder_flows` (`id`) ON DELETE CASCADE,
  INDEX `idx_flow_order` (`flow_id`,`step_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- PAYMENT SPLITS (installment schedule per credit repair case)
-- ============================================================================
CREATE TABLE IF NOT EXISTS `payment_splits` (
  `id`                   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `case_id`              INT UNSIGNED NOT NULL,
  `client_id`            INT UNSIGNED NOT NULL  COMMENT 'Denormalised for fast queries',
  `label`                VARCHAR(200) NOT NULL  DEFAULT 'Payment',
  `amount_cents`         INT UNSIGNED NOT NULL,
  `currency`             CHAR(3)      NOT NULL  DEFAULT 'USD',
  `due_date`             DATE         NOT NULL,
  `status`               ENUM('pending','processing','paid','overdue','cancelled') NOT NULL DEFAULT 'pending',
  `completion_source`    ENUM('authorize_link','manual') DEFAULT NULL,
  `paid_at`              DATETIME     DEFAULT NULL,
  `payments_id`          INT UNSIGNED DEFAULT NULL,
  `reminder_flow_id`     INT UNSIGNED DEFAULT NULL,
  `send_payment_link`    TINYINT(1)   NOT NULL DEFAULT 0,
  `notes`                TEXT         DEFAULT NULL,
  `created_by_admin_id`  INT UNSIGNED DEFAULT NULL,
  `created_at`           DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`           DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_splits_case`     (`case_id`),
  KEY `idx_splits_client`   (`client_id`),
  KEY `idx_splits_status`   (`status`),
  KEY `idx_splits_status_due` (`status`, `due_date`),
  KEY `idx_splits_due_date` (`due_date`),
  CONSTRAINT `fk_splits_case`    FOREIGN KEY (`case_id`)    REFERENCES `credit_repair_cases`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_splits_client`  FOREIGN KEY (`client_id`)  REFERENCES `clients`(`id`)             ON DELETE CASCADE,
  CONSTRAINT `fk_splits_payment` FOREIGN KEY (`payments_id`) REFERENCES `payments`(`id`)           ON DELETE SET NULL,
  CONSTRAINT `fk_splits_flow`    FOREIGN KEY (`reminder_flow_id`) REFERENCES `reminder_flows`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_splits_admin`   FOREIGN KEY (`created_by_admin_id`) REFERENCES `admins`(`id`)     ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- PAYMENT SPLIT TOKENS (secure one-time payment links per split)
-- ============================================================================
CREATE TABLE IF NOT EXISTS `payment_split_tokens` (
  `id`         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `split_id`   INT UNSIGNED NOT NULL,
  `token`      CHAR(36)     NOT NULL UNIQUE COMMENT 'UUID v4',
  `expires_at` DATETIME     NOT NULL,
  `used_at`    DATETIME     DEFAULT NULL,
  `created_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_split_tokens_token`   (`token`),
  KEY `idx_split_tokens_split`   (`split_id`),
  KEY `idx_split_tokens_expires` (`expires_at`),
  CONSTRAINT `fk_split_tokens_split`
    FOREIGN KEY (`split_id`) REFERENCES `payment_splits`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- COUPONS (promotional discount codes applied at registration)
-- ============================================================================
CREATE TABLE IF NOT EXISTS `coupons` (
  `id`                     INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `code`                   VARCHAR(50)  NOT NULL UNIQUE COMMENT 'Uppercase promo code, e.g. SAVE20',
  `description`            VARCHAR(255) DEFAULT NULL,
  `discount_type`          ENUM('percentage','fixed') NOT NULL DEFAULT 'percentage',
  `discount_value`         INT UNSIGNED NOT NULL COMMENT 'Percent (0-100) or cents amount',
  `min_amount_cents`       INT UNSIGNED NOT NULL DEFAULT 0,
  `max_uses`               INT UNSIGNED DEFAULT NULL COMMENT 'NULL = unlimited',
  `uses_count`             INT UNSIGNED NOT NULL DEFAULT 0,
  `applicable_packages`    JSON DEFAULT NULL COMMENT 'Array of package IDs; NULL means all',
  `valid_from`             DATETIME DEFAULT NULL,
  `expires_at`             DATETIME DEFAULT NULL,
  `is_active`              TINYINT(1) NOT NULL DEFAULT 1,
  `created_by_admin_id`    INT UNSIGNED DEFAULT NULL,
  `created_at`             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_coupons_code`   (`code`),
  KEY `idx_coupons_active` (`is_active`),
  KEY `idx_coupons_expires`(`expires_at`),
  CONSTRAINT `fk_coupons_admin`
    FOREIGN KEY (`created_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `reminder_flow_executions` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `flow_id` INT UNSIGNED NOT NULL,
  `client_id` INT UNSIGNED NOT NULL,
  `round_number` TINYINT UNSIGNED DEFAULT NULL COMMENT 'Round this execution was for (progress-report flows); duplicate guard key',
  `triggered_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `status` ENUM('completed','partial','failed') NOT NULL DEFAULT 'completed',
  `steps_executed` INT NOT NULL DEFAULT 0,
  `steps_scheduled` INT NOT NULL DEFAULT 0,
  `error_message` TEXT DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_rfe_flow` (`flow_id`),
  INDEX `idx_rfe_client` (`client_id`),
  INDEX `idx_rfe_triggered_at` (`triggered_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- ONBOARDING TASK TEMPLATES (admin-managed checklist library)
-- ============================================================================
CREATE TABLE IF NOT EXISTS `onboarding_task_templates` (
  `id`                 INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  `slug`               VARCHAR(100)  NOT NULL UNIQUE,
  `task_type`          ENUM('form','upload','sign_document') NOT NULL DEFAULT 'form',
  `title_en`           VARCHAR(255)  NOT NULL,
  `title_es`           VARCHAR(255)  NOT NULL,
  `description_en`     TEXT          DEFAULT NULL,
  `description_es`     TEXT          DEFAULT NULL,
  `content_html_en`    MEDIUMTEXT    DEFAULT NULL COMMENT 'sign_document EN body',
  `content_html_es`    MEDIUMTEXT    DEFAULT NULL COMMENT 'sign_document ES body',
  `form_fields_json`   JSON          DEFAULT NULL COMMENT 'array of field defs for form type',
  `upload_config_json` JSON          DEFAULT NULL COMMENT '{accept, max_mb} for upload type',
  `is_required`        TINYINT(1)    NOT NULL DEFAULT 1,
  `is_system`          TINYINT(1)    NOT NULL DEFAULT 0 COMMENT 'system tasks cannot be deleted',
  `sort_order`         SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `is_active`          TINYINT(1)    NOT NULL DEFAULT 1,
  `auto_assign`        TINYINT(1)    NOT NULL DEFAULT 1 COMMENT 'Auto-assign to new clients on payment confirmation',
  `created_at`         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_ott_active_order` (`is_active`, `sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- CLIENT TASK COMPLETIONS (per-case onboarding task progress)
-- ============================================================================
CREATE TABLE IF NOT EXISTS `client_task_completions` (
  `id`               INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  `client_id`        INT UNSIGNED  NOT NULL,
  `case_id`          INT UNSIGNED  NOT NULL,
  `task_template_id` INT UNSIGNED  NOT NULL,
  `status`           ENUM('pending','completed','skipped') NOT NULL DEFAULT 'pending',
  `form_data_json`   JSON          DEFAULT NULL,
  `file_storage_key` VARCHAR(500)  DEFAULT NULL,
  `file_name`        VARCHAR(255)  DEFAULT NULL,
  `file_mime`        VARCHAR(100)  DEFAULT NULL,
  `signature_name`   VARCHAR(150)  DEFAULT NULL,
  `signature_ip`     VARCHAR(45)   DEFAULT NULL,
  `completed_at`          DATETIME      DEFAULT NULL,
  `admin_review_status`   ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  `admin_notes`           TEXT          DEFAULT NULL,
  `admin_reviewed_at`     DATETIME      DEFAULT NULL,
  `created_at`       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_case_task` (`case_id`, `task_template_id`),
  KEY `idx_ctc_client`        (`client_id`),
  KEY `idx_ctc_case`          (`case_id`),
  KEY `idx_ctc_template`      (`task_template_id`),
  KEY `idx_ctc_admin_review`  (`admin_review_status`),
  CONSTRAINT `fk_ctc_client`
    FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_ctc_case`
    FOREIGN KEY (`case_id`) REFERENCES `credit_repair_cases`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_ctc_template`
    FOREIGN KEY (`task_template_id`) REFERENCES `onboarding_task_templates`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- SEED: Onboarding Task Templates
-- Applied by: 20260520_210000_seed_doc_templates_cleanup.sql
-- ============================================================================
INSERT INTO `onboarding_task_templates`
  (`id`, `slug`, `task_type`, `title_en`, `title_es`, `description_en`, `description_es`, `upload_config_json`, `is_required`, `is_system`, `sort_order`, `is_active`, `auto_assign`)
VALUES
  (664266, 'id_front',         'upload',        'Government ID — Front', 'ID Oficial — Frente',       'Front of your driver''s license or passport.', 'Frente de tu licencia de conducir o pasaporte.',          '{"accept":"image/*,application/pdf","max_mb":10}', 1, 1, 10, 1, 1),
  (664267, 'id_back',          'upload',        'Government ID — Back',  'ID Oficial — Reverso',      'Back of your photo ID.',                       'Reverso de tu identificación con foto.',                  '{"accept":"image/*,application/pdf","max_mb":10}', 1, 1, 20, 1, 1),
  (664268, 'ssn_card',         'upload',        'Social Security Card',  'Tarjeta de Seguro Social',  'Clear photo of your SSN card or a W-2.',       'Foto clara de tu tarjeta SSN o un W-2.',                  '{"accept":"image/*,application/pdf","max_mb":10}', 1, 1, 30, 1, 1),
  (664269, 'proof_of_address', 'upload',        'Proof of Address',      'Comprobante de Domicilio',  'Utility bill, lease, or bank statement.',      'Recibo de servicios, contrato o estado de cuenta.',       '{"accept":"image/*,application/pdf","max_mb":10}', 1, 1, 40, 1, 1),
  (1,      'service_agreement','sign_document', 'Service Agreement',     'Contrato de Servicios',     'Read and e-sign your service agreement.',      'Lee y firma electrónicamente tu contrato de servicios.',  NULL,                                              1, 1, 50, 1, 1)
ON DUPLICATE KEY UPDATE `sort_order` = VALUES(`sort_order`), `auto_assign` = VALUES(`auto_assign`);

-- ============================================================================
-- LEGAL DOCUMENTS (markdown bodies editable via admin Settings)
-- Applied by: 20260717_120000_legal_documents.sql
-- ============================================================================
CREATE TABLE IF NOT EXISTS `legal_documents` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `slug` VARCHAR(64) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `content_md` MEDIUMTEXT NOT NULL,
  `source_url` VARCHAR(500) DEFAULT NULL,
  `updated_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_legal_documents_slug` (`slug`),
  CONSTRAINT `fk_legal_documents_admin`
    FOREIGN KEY (`updated_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- CLIENT INFO REQUESTS (mid-pipeline staff → client data collection)
-- Applied by: 20260727_180000_client_info_requests.sql
-- ============================================================================
CREATE TABLE IF NOT EXISTS `client_info_requests` (
  `id`                      INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  `case_id`                 INT UNSIGNED  NOT NULL,
  `client_id`               INT UNSIGNED  NOT NULL,
  `created_by_admin_id`     INT UNSIGNED  DEFAULT NULL,
  `preset_key`              VARCHAR(64)   DEFAULT NULL,
  `title_en`                VARCHAR(255)  NOT NULL,
  `title_es`                VARCHAR(255)  NOT NULL,
  `message_en`              TEXT          DEFAULT NULL,
  `message_es`              TEXT          DEFAULT NULL,
  `fields_json`             JSON          NOT NULL,
  `status`                  ENUM(
                              'open',
                              'submitted',
                              'approved',
                              'rejected',
                              'cancelled'
                            ) NOT NULL DEFAULT 'open',
  `due_at`                  DATETIME      DEFAULT NULL,
  `response_json`           JSON          DEFAULT NULL,
  `secrets_ciphertext`      MEDIUMBLOB    DEFAULT NULL,
  `secrets_iv`              VARCHAR(64)   DEFAULT NULL,
  `secrets_tag`             VARCHAR(64)   DEFAULT NULL,
  `client_consented_at`     DATETIME      DEFAULT NULL,
  `client_consent_ip`       VARCHAR(45)   DEFAULT NULL,
  `terms_doc_updated_at`    DATETIME      DEFAULT NULL,
  `privacy_doc_updated_at`  DATETIME      DEFAULT NULL,
  `submitted_at`            DATETIME      DEFAULT NULL,
  `reviewed_at`             DATETIME      DEFAULT NULL,
  `reviewed_by_admin_id`    INT UNSIGNED  DEFAULT NULL,
  `rejection_reason`        TEXT          DEFAULT NULL,
  `created_at`              DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`              DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_cir_case`     (`case_id`),
  KEY `idx_cir_client`   (`client_id`),
  KEY `idx_cir_status`   (`status`),
  KEY `idx_cir_client_status` (`client_id`, `status`),
  CONSTRAINT `fk_cir_case`
    FOREIGN KEY (`case_id`) REFERENCES `credit_repair_cases`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_cir_client`
    FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `client_info_request_files` (
  `id`               INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  `request_id`       INT UNSIGNED  NOT NULL,
  `field_key`        VARCHAR(100)  NOT NULL,
  `file_name`        VARCHAR(255)  NOT NULL,
  `mime_type`        VARCHAR(100)  DEFAULT NULL,
  `file_size`        INT UNSIGNED  DEFAULT NULL,
  `storage_provider` ENUM('local','cdn') NOT NULL DEFAULT 'cdn',
  `storage_key`      VARCHAR(500)  NOT NULL,
  `encrypted`        TINYINT(1)    NOT NULL DEFAULT 1,
  `enc_iv`           VARCHAR(64)   DEFAULT NULL,
  `enc_tag`          VARCHAR(64)   DEFAULT NULL,
  `created_at`       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_cirf_request` (`request_id`),
  CONSTRAINT `fk_cirf_request`
    FOREIGN KEY (`request_id`) REFERENCES `client_info_requests`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- BULK CSV IMPORT JOBS (admin client import staging)
-- ============================================================================
CREATE TABLE IF NOT EXISTS `bulk_import_jobs` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `entity` ENUM('clients') NOT NULL DEFAULT 'clients',
  `uploaded_by_admin_id` INT UNSIGNED NOT NULL,
  `file_name` VARCHAR(255) NOT NULL,
  `file_sha256` CHAR(64) NOT NULL,
  `status` ENUM('validated','processing','committed','expired','failed') NOT NULL DEFAULT 'validated',
  `options_json` JSON DEFAULT NULL,
  `preview_json` JSON DEFAULT NULL,
  `result_json` JSON DEFAULT NULL,
  `row_count` INT NOT NULL DEFAULT 0,
  `created_count` INT NOT NULL DEFAULT 0,
  `skipped_count` INT NOT NULL DEFAULT 0,
  `error_count` INT NOT NULL DEFAULT 0,
  `expires_at` DATETIME NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `committed_at` DATETIME DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_bulk_import_status` (`status`),
  KEY `idx_bulk_import_uploader` (`uploaded_by_admin_id`, `created_at`),
  CONSTRAINT `fk_bulk_import_admin` FOREIGN KEY (`uploaded_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- LABELS (source + analysis layers) + PROSPECTS / CREDIT ANALYSIS
-- ============================================================================
CREATE TABLE IF NOT EXISTS `labels` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `slug` VARCHAR(80) NOT NULL,
  `name_en` VARCHAR(120) NOT NULL,
  `name_es` VARCHAR(120) NOT NULL,
  `layer` ENUM('source','analysis') NOT NULL,
  `color` VARCHAR(30) NOT NULL DEFAULT 'primary',
  `is_system` TINYINT(1) NOT NULL DEFAULT 1,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_labels_slug` (`slug`),
  KEY `idx_labels_layer` (`layer`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `client_labels` (
  `client_id` INT UNSIGNED NOT NULL,
  `label_id` INT UNSIGNED NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`client_id`, `label_id`),
  KEY `idx_client_labels_label` (`label_id`),
  CONSTRAINT `fk_client_labels_client` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_client_labels_label` FOREIGN KEY (`label_id`) REFERENCES `labels`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Credit file extraction jobs (shared Analysis + Progress engine)
CREATE TABLE IF NOT EXISTS `credit_file_extractions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `client_id` INT UNSIGNED DEFAULT NULL,
  `case_id` INT UNSIGNED DEFAULT NULL,
  `credit_analysis_id` INT UNSIGNED DEFAULT NULL,
  `report_wizard_session_id` INT UNSIGNED DEFAULT NULL,
  `purpose` ENUM('analysis','progress_before','progress_after','other') NOT NULL DEFAULT 'other',
  `file_name` VARCHAR(255) NOT NULL,
  `mime_type` VARCHAR(100) NOT NULL,
  `file_sha256` CHAR(64) DEFAULT NULL COMMENT 'SHA-256 of the uploaded file (identical-pull guard)',
  `file_size` INT UNSIGNED NOT NULL,
  `storage_key` VARCHAR(1000) NOT NULL COMMENT 'Encrypted file on CDN',
  `enc_iv` CHAR(32) NOT NULL,
  `enc_tag` CHAR(32) NOT NULL,
  `provider` VARCHAR(40) NOT NULL DEFAULT 'unknown' COMMENT 'smartcredit | equifax_3b | unknown (any provider is accepted)',
  `status` ENUM('queued','submitted','ready','failed') NOT NULL DEFAULT 'queued',
  `model` VARCHAR(80) DEFAULT NULL,
  `batch_id` VARCHAR(100) DEFAULT NULL,
  `attempts` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `text_skeleton_json` JSON DEFAULT NULL COMMENT 'Text-parser cross-check (recognized formats only)',
  `extracted_json` JSON DEFAULT NULL COMMENT 'CreditFile from Claude',
  `issues_json` JSON DEFAULT NULL COMMENT 'Cross-check issues for staff review',
  `confidence` DECIMAL(4,2) DEFAULT NULL,
  `image_pages` SMALLINT UNSIGNED DEFAULT NULL,
  `total_pages` SMALLINT UNSIGNED DEFAULT NULL,
  `error_message` VARCHAR(500) DEFAULT NULL,
  `created_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `submitted_at` DATETIME DEFAULT NULL,
  `completed_at` DATETIME DEFAULT NULL,
  `review_status` ENUM('pending','running','passed','needs_review','approved') DEFAULT NULL COMMENT 'Analysis review gate; NULL = legacy (approved)',
  `review_findings_json` JSON DEFAULT NULL COMMENT '{selfCheck, audit[], reconciledAdded, error}',
  `extract_version` VARCHAR(24) DEFAULT NULL COMMENT 'Reader prompt/schema/model fingerprint; same file + same version = reusable read',
  `read_mode` VARCHAR(16) DEFAULT NULL COMMENT 'direct | chunked | batch | reused | split_fallback',
  `read_parts` TINYINT UNSIGNED DEFAULT NULL COMMENT 'Page ranges read in parallel (chunked)',
  `read_ms` INT UNSIGNED DEFAULT NULL COMMENT 'Model time for the read (ms)',
  `output_tokens` INT UNSIGNED DEFAULT NULL COMMENT 'Model output tokens (sum of parts)',
  `reused_from_id` BIGINT UNSIGNED DEFAULT NULL COMMENT 'Ready read this row was copied from (same file)',
  `review_attempts` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `review_started_at` DATETIME DEFAULT NULL,
  `reviewed_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `reviewed_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_cfe_status` (`status`, `created_at`),
  KEY `idx_cfe_review` (`review_status`, `completed_at`),
  KEY `idx_cfe_client` (`client_id`),
  KEY `idx_cfe_case` (`case_id`),
  KEY `idx_cfe_credit_analysis` (`credit_analysis_id`),
  KEY `idx_cfe_wizard_session` (`report_wizard_session_id`),
  KEY `idx_cfe_batch` (`batch_id`),
  KEY `idx_cfe_reuse` (`file_sha256`, `extract_version`, `status`),
  CONSTRAINT `fk_cfe_client` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_cfe_case` FOREIGN KEY (`case_id`) REFERENCES `credit_repair_cases`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_cfe_admin` FOREIGN KEY (`created_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Staff marked an AI-read row as "not a real account" on one pull + bureau (Nov 12, 2026).
CREATE TABLE IF NOT EXISTS `credit_file_read_exclusions` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `extraction_id` BIGINT UNSIGNED NOT NULL,
  `bureau` ENUM('TU','EX','EQ') NOT NULL,
  `creditor` VARCHAR(255) NOT NULL,
  `mask` VARCHAR(64) DEFAULT NULL,
  `balance` DECIMAL(12,2) DEFAULT NULL,
  `date_opened` VARCHAR(20) DEFAULT NULL,
  `round_report_id` INT UNSIGNED DEFAULT NULL COMMENT 'Report the staff member was looking at',
  `created_by_admin_id` INT UNSIGNED NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_cfre_extraction` (`extraction_id`),
  CONSTRAINT `fk_cfre_extraction` FOREIGN KEY (`extraction_id`) REFERENCES `credit_file_extractions`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `credit_analyses` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `client_id` INT UNSIGNED NOT NULL,
  `mode` ENUM('client','agent') NOT NULL DEFAULT 'client',
  `submitter_first_name` VARCHAR(100) DEFAULT NULL,
  `submitter_last_name` VARCHAR(100) DEFAULT NULL,
  `agent_phone` VARCHAR(30) DEFAULT NULL,
  `rep_name` VARCHAR(150) DEFAULT NULL,
  `client_goal` VARCHAR(255) DEFAULT NULL,
  `text_language` ENUM('en','es') NOT NULL DEFAULT 'en',
  `notes` TEXT DEFAULT NULL,
  `report_file_name` VARCHAR(255) DEFAULT NULL,
  `report_mime_type` VARCHAR(100) DEFAULT NULL,
  `report_storage_key` VARCHAR(500) DEFAULT NULL,
  `provider_detected` VARCHAR(40) DEFAULT NULL,
  `extraction_status` ENUM('ok','empty','parse_failed','unsupported_type') DEFAULT NULL,
  `chars_extracted` INT UNSIGNED NOT NULL DEFAULT 0,
  `scores_json` JSON DEFAULT NULL,
  `negatives_json` JSON DEFAULT NULL,
  `labels_suggested_json` JSON DEFAULT NULL,
  `analyst_json` JSON DEFAULT NULL,
  `analysis_html` MEDIUMTEXT DEFAULT NULL,
  `analysis_text` MEDIUMTEXT DEFAULT NULL,
  `email_opt_in` TINYINT(1) NOT NULL DEFAULT 0,
  `email_sent_at` DATETIME DEFAULT NULL,
  `escrow_flag` TINYINT(1) DEFAULT NULL COMMENT 'NULL auto-detect | 1 in escrow (agent) | 0 not in escrow',
  `lender_score_model` VARCHAR(40) DEFAULT NULL COMMENT 'Lender score model, e.g. FICO 2/4/5 (mortgage)',
  `lender_score` SMALLINT UNSIGNED DEFAULT NULL COMMENT 'Lender middle score (agent-entered)',
  `lender_target_score` SMALLINT UNSIGNED DEFAULT NULL COMMENT 'Score the lender needs',
  `public_token` CHAR(32) DEFAULT NULL COMMENT 'Random hex handle for public/portal new-engine result access',
  `generated_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_credit_analyses_client` (`client_id`),
  KEY `idx_credit_analyses_generated` (`generated_at`),
  UNIQUE KEY `uq_credit_analyses_public_token` (`public_token`),
  CONSTRAINT `fk_credit_analyses_client` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- LEAD CREDIT INSIGHTS (one snapshot per credit report read)
-- Applied by: 20261026_180000_lead_credit_insights.sql
-- ============================================================================
CREATE TABLE IF NOT EXISTS `lead_credit_insights` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `client_id` INT UNSIGNED NOT NULL,
  `credit_file_extraction_id` INT UNSIGNED NOT NULL,
  `credit_analysis_id` INT UNSIGNED DEFAULT NULL,
  `purpose` VARCHAR(20) NOT NULL DEFAULT 'analysis' COMMENT 'analysis | progress_before | progress_after | other',
  `report_date` DATE DEFAULT NULL,
  `middle_score` SMALLINT UNSIGNED DEFAULT NULL,
  `target_score` SMALLINT UNSIGNED DEFAULT NULL,
  `points_to_target` SMALLINT UNSIGNED DEFAULT NULL,
  `projected_middle` SMALLINT UNSIGNED DEFAULT NULL,
  `readiness` ENUM('ready','close','long') DEFAULT NULL,
  `negatives_total` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `utilization_pct` SMALLINT UNSIGNED DEFAULT NULL,
  `inquiries_120d` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `active_loan_file` TINYINT(1) NOT NULL DEFAULT 0,
  `requested_by` VARCHAR(150) DEFAULT NULL COMMENT 'Lender tri-merge "Requested By" (referral partner name)',
  `est_value_usd` INT UNSIGNED NOT NULL DEFAULT 0,
  `heat_score` TINYINT UNSIGNED NOT NULL DEFAULT 0 COMMENT '0-100',
  `next_action` VARCHAR(40) DEFAULT NULL,
  `insights_json` JSON NOT NULL,
  `version` SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_lead_insights_extraction` (`credit_file_extraction_id`),
  KEY `idx_lead_insights_client` (`client_id`, `id`),
  KEY `idx_lead_insights_heat` (`heat_score`),
  KEY `idx_lead_insights_requested_by` (`requested_by`),
  CONSTRAINT `fk_lead_insights_client` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed system labels (source + analysis layers)
INSERT INTO `labels` (`slug`, `name_en`, `name_es`, `layer`, `color`, `is_system`, `sort_order`) VALUES
  ('web_analysis', 'Web analysis', 'Análisis web', 'source', 'primary', 1, 10),
  ('web_lead_review', 'Web lead (review)', 'Lead web (revisar)', 'source', 'secondary', 1, 15),
  ('get_started_wizard', 'Get started lead', 'Lead inicio', 'source', 'secondary', 1, 20),
  ('get_credit_report', 'Get credit report', 'Obtener reporte de crédito', 'source', 'primary', 1, 25),
  ('golf_tournament_prospect', 'Golf tournament prospect', 'Prospecto torneo de golf', 'source', 'accent', 1, 26),
  ('las_vegas_event', 'Las Vegas Event', 'Evento Las Vegas', 'source', 'accent', 1, 27),
  ('event_marketing', 'Event marketing', 'Marketing de eventos', 'source', 'primary', 1, 28),
  ('ofy', 'Options for Youth (OFY)', 'Options for Youth (OFY)', 'source', 'accent', 1, 29),
  ('allegiance', 'Allegiance STEAM Academy', 'Allegiance STEAM Academy', 'source', 'accent', 1, 30),
  ('agent_submission', 'Agent submission', 'Envío de agente', 'source', 'accent', 1, 31),
  ('referral', 'Referral', 'Referido', 'source', 'muted', 1, 40),
  ('realtor_broker', 'Realtor / Mortgage Broker', 'Agente inmobiliario / Broker hipotecario', 'source', 'accent', 1, 41),
  ('one_off_referral', 'One-off referral', 'Referido único', 'source', 'muted', 1, 42),
  ('affiliate_referral', 'Affiliate referral', 'Referido de afiliado', 'source', 'primary', 1, 50),
  ('funding_convert', 'Converted from funding', 'Convertido desde funding', 'source', 'accent', 1, 55),
  ('housing', 'Housing / Mortgage', 'Vivienda / Hipoteca', 'analysis', 'primary', 1, 100),
  ('auto', 'Auto loan', 'Préstamo de auto', 'analysis', 'accent', 1, 110),
  ('credit_card', 'Credit card', 'Tarjeta de crédito', 'analysis', 'destructive', 1, 120),
  ('collections', 'Collections', 'Cobros', 'analysis', 'destructive', 1, 130),
  ('student_loan', 'Student loan', 'Préstamo estudiantil', 'analysis', 'secondary', 1, 140),
  ('personal_loan', 'Personal loan', 'Préstamo personal', 'analysis', 'secondary', 1, 150),
  ('medical', 'Medical', 'Médico', 'analysis', 'muted', 1, 160),
  ('bankruptcy', 'Bankruptcy', 'Bancarrota', 'analysis', 'destructive', 1, 170),
  ('inquiry', 'Hard inquiry', 'Consulta dura', 'analysis', 'muted', 1, 180),
  ('other_derogatory', 'Other derogatory', 'Otro negativo', 'analysis', 'muted', 1, 190)
ON DUPLICATE KEY UPDATE
  `name_en` = VALUES(`name_en`),
  `name_es` = VALUES(`name_es`);

-- ============================================================================
-- ADMIN WORK HUB (My Tasks Kanban + HubSpot OAuth)
-- Applied by: 20260801_210000_admin_work_tasks_hubspot.sql
-- ============================================================================
CREATE TABLE IF NOT EXISTS `admin_work_tasks` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `title` VARCHAR(255) NOT NULL,
  `description` TEXT DEFAULT NULL,
  `status` ENUM('backlog','doing','done') NOT NULL DEFAULT 'backlog',
  `priority` ENUM('low','medium','high','urgent') NOT NULL DEFAULT 'medium',
  `due_at` DATETIME DEFAULT NULL,
  `labels_json` JSON DEFAULT NULL,
  `source` ENUM('optimum','hubspot') NOT NULL DEFAULT 'optimum',
  `hubspot_task_id` VARCHAR(64) DEFAULT NULL,
  `hubspot_owner_id` VARCHAR(64) DEFAULT NULL,
  `assignee_admin_id` INT UNSIGNED DEFAULT NULL,
  `case_id` INT UNSIGNED DEFAULT NULL COMMENT 'Optional link to credit_repair_cases.id',
  `created_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `last_synced_at` DATETIME DEFAULT NULL,
  `sync_error` VARCHAR(500) DEFAULT NULL,
  `pending_push` TINYINT(1) NOT NULL DEFAULT 0,
  `due_notified_at` DATETIME DEFAULT NULL COMMENT 'Last overdue/due reminder email sent to assignee',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_work_tasks_hubspot` (`hubspot_task_id`),
  KEY `idx_work_tasks_status` (`status`),
  KEY `idx_work_tasks_assignee` (`assignee_admin_id`),
  KEY `idx_work_tasks_case` (`case_id`),
  KEY `idx_work_tasks_due` (`due_at`),
  KEY `idx_work_tasks_source` (`source`),
  CONSTRAINT `fk_work_tasks_assignee`
    FOREIGN KEY (`assignee_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_work_tasks_case`
    FOREIGN KEY (`case_id`) REFERENCES `credit_repair_cases`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_work_tasks_creator`
    FOREIGN KEY (`created_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `admin_hubspot_connections` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `admin_id` INT UNSIGNED NOT NULL,
  `hub_id` VARCHAR(64) DEFAULT NULL,
  `hub_domain` VARCHAR(255) DEFAULT NULL,
  `token_ciphertext` MEDIUMBLOB NOT NULL,
  `token_iv` VARCHAR(64) NOT NULL,
  `token_tag` VARCHAR(64) NOT NULL,
  `scopes` TEXT DEFAULT NULL,
  `connected_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `revoked_at` DATETIME DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_hubspot_conn_admin` (`admin_id`),
  CONSTRAINT `fk_hubspot_conn_admin`
    FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `admin_hubspot_permissions` (
  `admin_id` INT UNSIGNED NOT NULL,
  `can_extract` TINYINT(1) NOT NULL DEFAULT 0,
  `granted_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `granted_at` DATETIME DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`admin_id`),
  CONSTRAINT `fk_hubspot_perm_admin`
    FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_hubspot_perm_granter`
    FOREIGN KEY (`granted_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- EVENT MARKETING (CRM section — companies / series / sessions / forms / regs)
-- Applied by: 20261001_171800_event_marketing.sql, 20261109_150000_event_marketing_lifecycle.sql
-- ============================================================================
CREATE TABLE IF NOT EXISTS `event_companies` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `slug` VARCHAR(80) NOT NULL,
  `name` VARCHAR(200) NOT NULL,
  `name_es` VARCHAR(200) DEFAULT NULL,
  `label_slug` VARCHAR(80) NOT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `sort_order` INT NOT NULL DEFAULT 0,
  `standalone` TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Public page hides the other events tabs',
  `booking_calendar_id` INT UNSIGNED DEFAULT NULL COMMENT 'Booking calendar shown on the event page',
  `welcome_heading_en` VARCHAR(500) NOT NULL,
  `welcome_heading_es` VARCHAR(500) NOT NULL,
  `welcome_body_en` TEXT NOT NULL,
  `welcome_body_es` TEXT NOT NULL,
  `offer_free_report` TINYINT(1) NOT NULL DEFAULT 1,
  `offer_comic` TINYINT(1) NOT NULL DEFAULT 0,
  `class_link_url` VARCHAR(500) DEFAULT NULL,
  `class_schedule_note_en` VARCHAR(500) DEFAULT NULL,
  `class_schedule_note_es` VARCHAR(500) DEFAULT NULL,
  `email_subject_en` VARCHAR(500) NOT NULL,
  `email_subject_es` VARCHAR(500) NOT NULL,
  `email_body_en` TEXT NOT NULL,
  `email_body_es` TEXT NOT NULL,
  `sms_body_en` VARCHAR(500) NOT NULL,
  `sms_body_es` VARCHAR(500) NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_event_companies_slug` (`slug`),
  KEY `idx_event_companies_active` (`is_active`, `sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `event_series` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `company_id` INT UNSIGNED NOT NULL,
  `slug` VARCHAR(80) NOT NULL,
  `name_en` VARCHAR(200) NOT NULL,
  `name_es` VARCHAR(200) NOT NULL,
  `kind` ENUM('in_person','online','hybrid') NOT NULL DEFAULT 'in_person',
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_event_series_company_slug` (`company_id`, `slug`),
  KEY `idx_event_series_company` (`company_id`, `is_active`, `sort_order`),
  CONSTRAINT `fk_event_series_company` FOREIGN KEY (`company_id`) REFERENCES `event_companies`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `event_sessions` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `company_id` INT UNSIGNED NOT NULL,
  `series_id` INT UNSIGNED NOT NULL,
  `short_code` VARCHAR(32) NOT NULL,
  `title_en` VARCHAR(255) NOT NULL,
  `title_es` VARCHAR(255) NOT NULL,
  `starts_at` DATETIME NOT NULL COMMENT 'Wall time in America/Los_Angeles (stored as DATETIME)',
  `ends_at` DATETIME DEFAULT NULL,
  `location_en` VARCHAR(500) DEFAULT NULL,
  `location_es` VARCHAR(500) DEFAULT NULL,
  `capacity` INT UNSIGNED DEFAULT NULL,
  `status` ENUM('scheduled','cancelled','completed') NOT NULL DEFAULT 'scheduled',
  `checkin_token` VARCHAR(40) DEFAULT NULL COMMENT 'Secret for the door self check-in QR (/e/checkin/:token)',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_event_sessions_short_code` (`short_code`),
  UNIQUE KEY `uq_event_sessions_checkin_token` (`checkin_token`),
  KEY `idx_event_sessions_company_starts` (`company_id`, `status`, `starts_at`),
  KEY `idx_event_sessions_series` (`series_id`, `starts_at`),
  CONSTRAINT `fk_event_sessions_company` FOREIGN KEY (`company_id`) REFERENCES `event_companies`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_event_sessions_series` FOREIGN KEY (`series_id`) REFERENCES `event_series`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `event_printed_qrs` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `path` VARCHAR(255) NOT NULL COMMENT 'Exact path encoded in the printed QR, e.g. /e/ofy/s/ofy-chino-1001 or / (homepage)',
  `label` VARCHAR(200) NOT NULL,
  `session_id` INT UNSIGNED DEFAULT NULL COMMENT 'Attached event session;

-- Booking calendars: 1:1 call scheduling shown on event pages (LA wall-clock times)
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

CREATE TABLE IF NOT EXISTS `event_form_fields` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `company_id` INT UNSIGNED NOT NULL,
  `field_key` VARCHAR(64) NOT NULL,
  `label_en` VARCHAR(200) NOT NULL,
  `label_es` VARCHAR(200) NOT NULL,
  `field_type` ENUM('text','email','phone','textarea','select','checkbox','language') NOT NULL DEFAULT 'text',
  `options_json` JSON DEFAULT NULL,
  `is_required` TINYINT(1) NOT NULL DEFAULT 0,
  `is_system` TINYINT(1) NOT NULL DEFAULT 0,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_event_form_fields_company_key` (`company_id`, `field_key`),
  KEY `idx_event_form_fields_company` (`company_id`, `is_active`, `sort_order`),
  CONSTRAINT `fk_event_form_fields_company` FOREIGN KEY (`company_id`) REFERENCES `event_companies`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `event_registrations` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `client_id` INT UNSIGNED NOT NULL,
  `company_id` INT UNSIGNED NOT NULL,
  `series_id` INT UNSIGNED DEFAULT NULL,
  `session_id` INT UNSIGNED DEFAULT NULL,
  `answers_json` JSON DEFAULT NULL,
  `source_qr` ENUM('company','session') NOT NULL DEFAULT 'company',
  `checked_in_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `status` ENUM('registered','waitlisted','cancelled') NOT NULL DEFAULT 'registered',
  `check_in_method` ENUM('staff','self','import') DEFAULT NULL,
  `profile_mismatch` TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Typed name/phone differs from the existing CRM record (CRM kept as is)',
  `reminder_24h_sent_at` DATETIME DEFAULT NULL,
  `reminder_2h_sent_at` DATETIME DEFAULT NULL,
  `followup_sent_at` DATETIME DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_event_reg_session_client` (`session_id`, `client_id`),
  KEY `idx_event_reg_session_status` (`session_id`, `status`),
  KEY `idx_event_reg_client` (`client_id`),
  KEY `idx_event_reg_company` (`company_id`, `created_at`),
  KEY `idx_event_reg_session` (`session_id`),
  CONSTRAINT `fk_event_reg_client` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_event_reg_company` FOREIGN KEY (`company_id`) REFERENCES `event_companies`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_event_reg_series` FOREIGN KEY (`series_id`) REFERENCES `event_series`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_event_reg_session` FOREIGN KEY (`session_id`) REFERENCES `event_sessions`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- PLATFORM BILLING (OFG -> platform owner). Applied by: 20261022_190000_platform_billing.sql
-- ============================================================================
CREATE TABLE IF NOT EXISTS `billing_usage_events` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `occurred_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `service` VARCHAR(30) NOT NULL COMMENT 'anthropic | mcp | platform',
  `action` VARCHAR(60) NOT NULL COMMENT 'billing_prices.action',
  `quantity` DECIMAL(14,4) NOT NULL DEFAULT 1,
  `unit` VARCHAR(20) NOT NULL DEFAULT 'call',
  `model` VARCHAR(80) DEFAULT NULL,
  `input_tokens` INT UNSIGNED DEFAULT NULL,
  `output_tokens` INT UNSIGNED DEFAULT NULL,
  `cache_read_tokens` INT UNSIGNED DEFAULT NULL,
  `cache_write_tokens` INT UNSIGNED DEFAULT NULL,
  `provider_cost_usd` DECIMAL(12,6) DEFAULT NULL COMMENT 'Real provider cost (informational)',
  `admin_id` INT UNSIGNED DEFAULT NULL,
  `client_id` INT UNSIGNED DEFAULT NULL,
  `ref_type` VARCHAR(40) DEFAULT NULL,
  `ref_id` VARCHAR(64) DEFAULT NULL,
  `metadata_json` JSON DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_billing_usage_occurred` (`occurred_at`),
  KEY `idx_billing_usage_action_occurred` (`action`, `occurred_at`),
  KEY `idx_billing_usage_admin_occurred` (`admin_id`, `occurred_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `billing_prices` (
  `action` VARCHAR(60) NOT NULL,
  `service` VARCHAR(30) NOT NULL,
  `unit` VARCHAR(20) NOT NULL DEFAULT 'call',
  `unit_price_usd` DECIMAL(12,6) NOT NULL DEFAULT 0,
  `markup` DECIMAL(6,3) NOT NULL DEFAULT 2.000 COMMENT 'Suggested price = measured cost x markup',
  `billable` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '1 = on the invoice; 0 = usage shown only',
  `sort_order` INT NOT NULL DEFAULT 100,
  `updated_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`action`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Scheduled price changes: applied by the billing cron once the month starts and the previous
-- month's invoice exists; applied rows stay as history (20261124_010000). Pending: 2026-12 suite → $671.
CREATE TABLE IF NOT EXISTS `billing_price_changes` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `effective_month` CHAR(7) NOT NULL COMMENT 'YYYY-MM (UTC): first month billed at the new price',
  `action` VARCHAR(64) NOT NULL COMMENT 'billing_prices.action',
  `unit_price_usd` DECIMAL(12,6) NOT NULL,
  `note` VARCHAR(255) DEFAULT NULL,
  `applied_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_billing_price_change` (`effective_month`, `action`),
  KEY `idx_billing_price_changes_pending` (`applied_at`, `effective_month`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `billing_prices` (`action`, `service`, `unit`, `unit_price_usd`, `billable`, `sort_order`) VALUES
  -- OFG Operating Suite ($582/month): 20261023_010000 split + 20261023_020000 reduced to $580, 20261023_030000 → $582, 20261023_040000 cents
  ('suite_credit_intelligence', 'suite', 'month', 152.35, 1, 1),
  ('suite_communications_hub', 'suite', 'month', 109.80, 1, 2),
  ('suite_crm_automations', 'suite', 'month', 94.65, 1, 3),
  ('suite_cloud_infrastructure', 'suite', 'month', 95.40, 1, 4),
  ('suite_security_compliance', 'suite', 'month', 54.95, 1, 5),
  ('suite_managed_support', 'suite', 'month', 74.85, 1, 6),
  ('mcp_tool_call', 'mcp', 'call', 0.01, 1, 7),
  ('ai_credit_report_read', 'anthropic', 'call', 0, 0, 10),
  ('ai_credit_review', 'anthropic', 'call', 0, 0, 11),
  ('ai_progress_report', 'anthropic', 'call', 0, 0, 12),
  ('ai_inbound_reply', 'anthropic', 'call', 0, 0, 13),
  ('ai_reply_suggestions', 'anthropic', 'call', 0, 0, 14),
  ('ai_admin_chat', 'anthropic', 'call', 0, 0, 15),
  ('ai_morning_digest', 'anthropic', 'call', 0, 0, 16);

CREATE TABLE IF NOT EXISTS `billing_invoices` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `period_month` CHAR(7) NOT NULL COMMENT 'YYYY-MM',
  `period_start` DATETIME NOT NULL,
  `period_end` DATETIME NOT NULL,
  `lines_json` JSON NOT NULL,
  `total_usd` DECIMAL(12,2) NOT NULL,
  `status` VARCHAR(20) NOT NULL DEFAULT 'pending' COMMENT 'pending | open | paid | void | uncollectible | failed',
  `stripe_invoice_id` VARCHAR(64) DEFAULT NULL,
  `hosted_invoice_url` VARCHAR(500) DEFAULT NULL,
  `invoice_pdf_url` VARCHAR(500) DEFAULT NULL,
  `error_message` VARCHAR(500) DEFAULT NULL,
  `paid_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_billing_invoice_period` (`period_month`),
  KEY `idx_billing_invoice_stripe` (`stripe_invoice_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- GF-8 Productivity scorecard
CREATE TABLE IF NOT EXISTS `productivity_days_off` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `admin_id` INT UNSIGNED NOT NULL,
  `day` DATE NOT NULL COMMENT 'America/Los_Angeles calendar day',
  `reason` VARCHAR(120) DEFAULT NULL,
  `created_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_prod_dayoff` (`admin_id`, `day`),
  CONSTRAINT `fk_prod_dayoff_admin` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `productivity_scores` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `admin_id` INT UNSIGNED NOT NULL,
  `score_date` DATE NOT NULL COMMENT 'America/Los_Angeles day',
  `profile` VARCHAR(20) NOT NULL,
  `total` DECIMAL(5,1) DEFAULT NULL COMMENT 'NULL = not graded (day off / nothing pending)',
  `grade` CHAR(1) DEFAULT NULL,
  `level` VARCHAR(10) NOT NULL DEFAULT 'bronze',
  `metrics_json` JSON NOT NULL COMMENT 'Per metric: score, raw, target, weight, locked, graded, evidence ids',
  `final` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '1 = locked at 4:40 PM',
  `slack_sent_at` DATETIME DEFAULT NULL,
  `computed_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_prod_score_day` (`admin_id`, `score_date`),
  KEY `idx_prod_score_date` (`score_date`),
  CONSTRAINT `fk_prod_score_admin` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `productivity_badges` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `admin_id` INT UNSIGNED NOT NULL,
  `badge_key` VARCHAR(40) NOT NULL,
  `earned_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_prod_badge` (`admin_id`, `badge_key`),
  CONSTRAINT `fk_prod_badge_admin` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Browser softphone errors / busy-rejections with device context (Nov 17, 2026).
CREATE TABLE IF NOT EXISTS `voice_client_events` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `admin_id` INT UNSIGNED NOT NULL,
  `call_sid` VARCHAR(64) DEFAULT NULL,
  `direction` ENUM('incoming','outgoing','device') NOT NULL,
  `event` VARCHAR(40) NOT NULL COMMENT 'error | rejected_busy',
  `error_code` INT DEFAULT NULL COMMENT 'Twilio Voice SDK code, e.g. 53405',
  `error_message` VARCHAR(500) DEFAULT NULL,
  `seconds_since_answer` DECIMAL(8,2) DEFAULT NULL COMMENT 'Incoming: time between tapping answer and the error',
  `is_mobile` TINYINT(1) DEFAULT NULL,
  `platform` VARCHAR(40) DEFAULT NULL,
  `browser` VARCHAR(40) DEFAULT NULL,
  `network_type` VARCHAR(30) DEFAULT NULL COMMENT 'Network Information API when the browser exposes it (not Safari)',
  `visibility` VARCHAR(20) DEFAULT NULL COMMENT 'document.visibilityState when it happened',
  `online` TINYINT(1) DEFAULT NULL,
  `mic_permission` VARCHAR(20) DEFAULT NULL,
  `user_agent` VARCHAR(400) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_vce_admin_created` (`admin_id`, `created_at`),
  KEY `idx_vce_call` (`call_sid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Holiday greetings (Nov 17, 2026): one approved SMS per holiday per year; nothing sends unapproved.
CREATE TABLE IF NOT EXISTS `holiday_greetings` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `holiday_key` VARCHAR(32) NOT NULL COMMENT 'thanksgiving | christmas | new_year | independence_day | mothers_day | fathers_day | valentines',
  `year` SMALLINT UNSIGNED NOT NULL,
  `send_at` DATETIME NOT NULL COMMENT 'Wall time America/Los_Angeles',
  `status` ENUM('draft','approved','sending','sent','skipped','cancelled') NOT NULL DEFAULT 'draft',
  `body_en` TEXT NOT NULL,
  `body_es` TEXT NOT NULL,
  `media_url` VARCHAR(1000) DEFAULT NULL,
  `media_content_type` VARCHAR(120) DEFAULT NULL,
  `audience_json` JSON DEFAULT NULL COMMENT 'Client statuses + recent-texter window used to pick recipients',
  `approved_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `approved_at` DATETIME DEFAULT NULL,
  `sent_at` DATETIME DEFAULT NULL,
  `stats_json` JSON DEFAULT NULL COMMENT 'queued / sent / failed / skipped counts',
  `reminders_json` JSON DEFAULT NULL COMMENT 'Approval reminders already sent (7d / 2d / skipped)',
  `updated_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_holiday_year` (`holiday_key`, `year`),
  KEY `idx_hg_status_send` (`status`, `send_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `holiday_greeting_recipients` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `greeting_id` INT UNSIGNED NOT NULL,
  `client_id` INT UNSIGNED NOT NULL,
  `phone` VARCHAR(20) NOT NULL,
  `lang` ENUM('en','es') NOT NULL DEFAULT 'en',
  `sender_admin_id` INT UNSIGNED DEFAULT NULL COMMENT 'Client owner whose OFG line sends it',
  `status` ENUM('queued','sent','failed','skipped') NOT NULL DEFAULT 'queued',
  `skip_reason` VARCHAR(80) DEFAULT NULL,
  `conversation_id` INT UNSIGNED DEFAULT NULL,
  `message_id` INT UNSIGNED DEFAULT NULL,
  `error_message` VARCHAR(500) DEFAULT NULL,
  `sent_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_hgr_greeting_client` (`greeting_id`, `client_id`),
  KEY `idx_hgr_status` (`greeting_id`, `status`),
  KEY `idx_hgr_conversation` (`conversation_id`, `sent_at`),
  CONSTRAINT `fk_hgr_greeting` FOREIGN KEY (`greeting_id`) REFERENCES `holiday_greetings`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Numbers that texted STOP (TCPA). START removes. Every bulk / automated SMS skips them.
CREATE TABLE IF NOT EXISTS `sms_opt_outs` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `phone_last10` CHAR(10) NOT NULL,
  `phone` VARCHAR(20) NOT NULL,
  `keyword` VARCHAR(20) DEFAULT NULL,
  `source` VARCHAR(40) NOT NULL DEFAULT 'inbound_keyword',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_sms_opt_out_last10` (`phone_last10`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Out of office (Nov 17, 2026): backups by language and a return date; auto-replies and client care use it.
CREATE TABLE IF NOT EXISTS `admin_out_of_office` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `admin_id` INT UNSIGNED NOT NULL,
  `starts_on` DATE NOT NULL COMMENT 'First day away (Pacific)',
  `returns_on` DATE NOT NULL COMMENT 'First day back (Pacific)',
  `backup_en_admin_id` INT UNSIGNED DEFAULT NULL,
  `backup_es_admin_id` INT UNSIGNED DEFAULT NULL,
  `note_en` VARCHAR(200) DEFAULT NULL COMMENT 'Optional, e.g. "I am in Mexico"',
  `note_es` VARCHAR(200) DEFAULT NULL,
  `auto_reply_en` VARCHAR(320) DEFAULT NULL COMMENT 'Exact auto-reply for English clients on this person''s line while away',
  `auto_reply_es` VARCHAR(320) DEFAULT NULL COMMENT 'Exact auto-reply for Spanish clients on this person''s line while away',
  `cancelled_at` DATETIME DEFAULT NULL,
  `created_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_ooo_admin_dates` (`admin_id`, `starts_on`, `returns_on`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Client care (Nov 17, 2026): one tracked Slack #client-care post per open conversation.
CREATE TABLE IF NOT EXISTS `client_care_items` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `conversation_id` INT UNSIGNED NOT NULL,
  `client_id` INT UNSIGNED DEFAULT NULL,
  `contact_id` INT UNSIGNED DEFAULT NULL,
  `unknown_contact_id` INT UNSIGNED DEFAULT NULL,
  `channel` ENUM('sms','call') NOT NULL DEFAULT 'sms',
  `lang` ENUM('en','es') NOT NULL DEFAULT 'en',
  `owner_admin_id` INT UNSIGNED DEFAULT NULL COMMENT 'Who answers (language owner, or their backup when out of office)',
  `line_admin_id` INT UNSIGNED DEFAULT NULL COMMENT 'Owner of the OFG line the client used',
  `display_name` VARCHAR(200) DEFAULT NULL,
  `last_text` VARCHAR(600) DEFAULT NULL,
  `topic` VARCHAR(120) DEFAULT NULL,
  `message_count` SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  `status` ENUM('open','done') NOT NULL DEFAULT 'open',
  `done_how` VARCHAR(30) DEFAULT NULL COMMENT 'ofg_reply | ai_answered | slack_check | expired | removed',
  `done_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `slack_channel` VARCHAR(40) DEFAULT NULL,
  `slack_ts` VARCHAR(40) DEFAULT NULL,
  `auto_reply_at` DATETIME DEFAULT NULL,
  `reminded_at` DATETIME DEFAULT NULL,
  `escalated_at` DATETIME DEFAULT NULL,
  `opened_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `done_at` DATETIME DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_cci_conversation_status` (`conversation_id`, `status`),
  KEY `idx_cci_status_opened` (`status`, `opened_at`),
  CONSTRAINT `fk_cci_conversation` FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
