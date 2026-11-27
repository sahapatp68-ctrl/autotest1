-- ============================================================================
-- Migration: Add Google Sign-In & LINE Login OAuth support to smart_autoparts_db
-- Safe to run on an existing database in phpMyAdmin (non-destructive)
-- ============================================================================

USE `smart_autoparts_db`;

-- 1. Allow NULL password_hash for OAuth-only users and add optional unique email
ALTER TABLE `users`
  MODIFY `password_hash` VARCHAR(255) NULL,
  ADD COLUMN `email` VARCHAR(191) NULL AFTER `full_name`,
  ADD UNIQUE KEY `uq_users_email` (`email`);

-- 2. Create OAuth provider mapping table (Google / LINE)
CREATE TABLE IF NOT EXISTS `user_oauth_accounts` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT UNSIGNED NOT NULL,
  `provider` ENUM('google', 'line') NOT NULL,
  `provider_user_id` VARCHAR(128) NOT NULL,
  `provider_email` VARCHAR(191) NULL,
  `avatar_url` VARCHAR(500) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_oauth_provider_uid` (`provider`, `provider_user_id`),
  UNIQUE KEY `uq_oauth_user_provider` (`user_id`, `provider`),
  CONSTRAINT `fk_oauth_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
