-- ============================================================================
-- Smart Inventory & Reorder Point Alert System (Automotive Spare Parts)
-- Compatible with CAMPP: MySQL 8.4.0 (Port 3307) & phpMyAdmin
-- Step 1: Import this file (schema.sql) first in phpMyAdmin
-- Step 2: Import database/seed.sql to load users, sample parts, and sales logs
-- ============================================================================

CREATE DATABASE IF NOT EXISTS `smart_autoparts_db`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `smart_autoparts_db`;

-- ----------------------------------------------------------------------------
-- 1. Table: users
-- Stores accounts with Argon2id password hashes and RBAC roles
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `users` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `username` VARCHAR(64) NOT NULL,
  `password_hash` VARCHAR(255) NULL,
  `role` ENUM('admin', 'inventory', 'sales') NOT NULL DEFAULT 'sales',
  `full_name` VARCHAR(120) NOT NULL,
  `email` VARCHAR(191) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_username` (`username`),
  UNIQUE KEY `uq_users_email` (`email`),
  KEY `idx_users_role` (`role`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 2. Table: parts
-- Automotive spare parts with rack location, pricing, stock, and ROP formula:
-- rop = CEIL((avg_daily_demand * lead_time_days) + safety_stock)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `parts` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `sku` VARCHAR(64) NOT NULL,
  `part_name` VARCHAR(180) NOT NULL,
  `car_model` VARCHAR(150) NOT NULL,
  `rack_location` VARCHAR(50) NOT NULL,
  `cost_price` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  `sale_price` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  `stock_qty` INT NOT NULL DEFAULT 0,
  `avg_daily_demand` DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  `lead_time_days` INT UNSIGNED NOT NULL DEFAULT 1,
  `safety_stock` INT UNSIGNED NOT NULL DEFAULT 0,
  `rop` INT UNSIGNED NOT NULL DEFAULT 0,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_parts_sku` (`sku`),
  KEY `idx_parts_name` (`part_name`),
  KEY `idx_parts_car_model` (`car_model`),
  KEY `idx_parts_rack` (`rack_location`),
  KEY `idx_parts_rop_alert` (`stock_qty`, `rop`),
  CONSTRAINT `chk_parts_stock_non_negative` CHECK (`stock_qty` >= 0),
  CONSTRAINT `chk_parts_prices_non_negative` CHECK (`cost_price` >= 0 AND `sale_price` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 3. Table: stock_transactions
-- Immutable audit log of every SALE and RESTOCK operation
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `stock_transactions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `part_id` INT UNSIGNED NOT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  `tx_type` ENUM('SALE', 'RESTOCK') NOT NULL,
  `qty_change` INT NOT NULL,
  `stock_before` INT NOT NULL,
  `stock_after` INT NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_tx_part_id` (`part_id`),
  KEY `idx_tx_user_id` (`user_id`),
  KEY `idx_tx_type_created` (`tx_type`, `created_at`),
  KEY `idx_tx_created_at` (`created_at`),
  CONSTRAINT `fk_tx_part`
    FOREIGN KEY (`part_id`) REFERENCES `parts` (`id`)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT `fk_tx_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 4. Table: user_oauth_accounts
-- Maps Google Sign-In and LINE Login identities to local users (1:0..N)
-- ----------------------------------------------------------------------------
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
