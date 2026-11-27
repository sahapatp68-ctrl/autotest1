-- ============================================================================
-- Smart Inventory & Reorder Point Alert System - Seed Data for CAMPP MySQL 8.4
-- Import this file in phpMyAdmin AFTER importing database/schema.sql
-- ============================================================================

USE `smart_autoparts_db`;

-- ----------------------------------------------------------------------------
-- 1. Seed Users (Real Argon2id hashes compatible with PHP 8.5 password_verify)
--    admin     / admin1234  (เจ้าของร้าน)
--    inventory / inv1234    (เจ้าหน้าที่คลัง)
--    sales     / sales1234  (พนักงานขาย)
-- ----------------------------------------------------------------------------
INSERT INTO `users` (`username`, `password_hash`, `role`, `full_name`) VALUES
  ('admin',     '$argon2id$v=19$m=65536,t=4,p=1$DN2qDHTN0YROrhFRWgD5Hg$3AAFVMT8IiVrPcozAQVCpJSTsqjtZ0lAhddaFDDIL5s', 'admin',     'สมชาย กิจเจริญ (เจ้าของร้าน)'),
  ('inventory', '$argon2id$v=19$m=65536,t=4,p=1$Pw888sRACmz+X2SnNjFpmw$bIi/MsCqRlI5z5VQ4tRDDp36f1uFKFpo7uHI0iDGxdQ', 'inventory', 'วิชัย คลังสิน (เจ้าหน้าที่คลัง)'),
  ('sales',     '$argon2id$v=19$m=65536,t=4,p=1$RPUURW3xwa4U2peFsVZCIw$JXoIkqH/KuBcr4cCNqmxQxugfS8ZLVnnRsnF0tSBSvc', 'sales',     'พิมพ์ชนก ขายดี (พนักงานขาย)')
ON DUPLICATE KEY UPDATE
  `password_hash` = VALUES(`password_hash`),
  `role`          = VALUES(`role`),
  `full_name`     = VALUES(`full_name`);

-- ----------------------------------------------------------------------------
-- 2. Seed Automotive Spare Parts (Fast-Moving & Slow-Moving)
--    ROP = CEIL((avg_daily_demand * lead_time_days) + safety_stock)
-- ----------------------------------------------------------------------------
INSERT INTO `parts`
  (`sku`, `part_name`, `car_model`, `rack_location`, `cost_price`, `sale_price`, `stock_qty`, `avg_daily_demand`, `lead_time_days`, `safety_stock`, `rop`)
VALUES
  ('OIL-TOY-001', 'ไส้กรองน้ำมันเครื่อง Toyota แท้',        'Toyota Vios / Yaris / Altis',          'A1-01', 120.00,  220.00, 12, 4.50,  4, 10, 28),
  ('BRK-HON-002', 'ผ้าเบรกหน้า Honda เซรามิก',              'Honda Civic FC / FE / City',           'A1-04', 850.00, 1450.00,  6, 1.80,  5,  5, 14),
  ('DSL-ISU-003', 'กรองโซล่า Isuzu Blue Power',             'Isuzu D-Max 1.9 / 3.0 / MU-X',         'A2-03', 260.00,  460.00, 18, 3.80,  4,  8, 24),
  ('SPK-NGK-004', 'หัวเทียนอิริเดียม NGK (ชุด 4 หัว)',       'Honda Jazz / Mazda 2 / Toyota Vios',   'B1-01', 680.00, 1120.00, 25, 3.50,  4,  7, 21),
  ('BLT-TOY-005', 'สายพานหน้าเครื่อง Toyota Revo',          'Toyota Hilux Revo / Fortuner 2.4',     'B1-05', 390.00,  690.00,  5, 1.30,  5,  4, 11),
  ('WIP-BSH-006', 'ใบปัดน้ำฝน Bosch AeroTwin 24"/14"',      'Universal / Toyota / Honda / Isuzu',   'A3-01', 240.00,  450.00, 20, 3.20,  3,  7, 17),
  ('BAT-GS-007',  'แบตเตอรี่แห้ง GS MF 65Ah (12V)',          'Isuzu D-Max / Toyota Revo / Vigo',     'E1-01', 1850.00,2650.00, 11, 1.50,  4,  4, 10),
  ('AIR-TOY-008', 'กรองอากาศเครื่องยนต์ Toyota Altis',       'Toyota Corolla Altis 2014-2023',       'A2-01', 170.00,  320.00, 44, 2.50,  4,  8, 18),
  ('SHK-KYB-009', 'โช้คอัพหน้า KYB New SR Special',         'Toyota Corolla Altis / Camry',         'C1-03', 1950.00,3150.00, 16, 0.30,  7,  3,  6),
  ('ALT-DEN-010', 'ไดชาร์จ Denso 12V 90A แท้',              'Mitsubishi Triton / Pajero Sport',     'C2-01', 3600.00,5400.00, 10, 0.15, 10,  2,  4),
  ('RAD-NSN-011', 'หม้อน้ำอลูมิเนียม Nissan Almera',        'Nissan Almera / March 1.2',            'D1-02', 1650.00,2750.00, 12, 0.20,  7,  2,  4),
  ('CMP-DEN-012', 'คลัตช์คอมแอร์ Denso แท้',                'Honda CR-V / Accord G9',               'C2-04', 1450.00,2350.00,  9, 0.12,  8,  2,  3)
ON DUPLICATE KEY UPDATE
  `part_name`        = VALUES(`part_name`),
  `car_model`        = VALUES(`car_model`),
  `rack_location`    = VALUES(`rack_location`),
  `cost_price`       = VALUES(`cost_price`),
  `sale_price`       = VALUES(`sale_price`),
  `avg_daily_demand` = VALUES(`avg_daily_demand`),
  `lead_time_days`   = VALUES(`lead_time_days`),
  `safety_stock`     = VALUES(`safety_stock`),
  `rop`              = VALUES(`rop`);

-- ----------------------------------------------------------------------------
-- 3. Seed 30-Day Sample Stock Transactions (Idempotent: skips if already seeded)
-- ----------------------------------------------------------------------------
SET @inv_id    = (SELECT `id` FROM `users` WHERE `username` = 'inventory' LIMIT 1);
SET @sales_id  = (SELECT `id` FROM `users` WHERE `username` = 'sales'     LIMIT 1);
SET @tx_exists = (SELECT COUNT(*) FROM `stock_transactions`);

-- Fast-Moving: OIL-TOY-001 (90 units sold in 30d)
INSERT INTO `stock_transactions` (`part_id`, `user_id`, `tx_type`, `qty_change`, `stock_before`, `stock_after`, `created_at`)
SELECT `id`, @inv_id,   'RESTOCK',  80, 22, 102, DATE_SUB(NOW(), INTERVAL 26 DAY) FROM `parts` WHERE `sku` = 'OIL-TOY-001' AND @tx_exists = 0
UNION ALL
SELECT `id`, @sales_id, 'SALE',    -35, 102,  67, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM `parts` WHERE `sku` = 'OIL-TOY-001' AND @tx_exists = 0
UNION ALL
SELECT `id`, @sales_id, 'SALE',    -35,  67,  32, DATE_SUB(NOW(), INTERVAL 10 DAY) FROM `parts` WHERE `sku` = 'OIL-TOY-001' AND @tx_exists = 0
UNION ALL
SELECT `id`, @sales_id, 'SALE',    -20,  32,  12, NOW()                             FROM `parts` WHERE `sku` = 'OIL-TOY-001' AND @tx_exists = 0;

-- Fast-Moving: DSL-ISU-003 (78 units sold in 30d)
INSERT INTO `stock_transactions` (`part_id`, `user_id`, `tx_type`, `qty_change`, `stock_before`, `stock_after`, `created_at`)
SELECT `id`, @inv_id,   'RESTOCK',  70, 26, 96, DATE_SUB(NOW(), INTERVAL 25 DAY) FROM `parts` WHERE `sku` = 'DSL-ISU-003' AND @tx_exists = 0
UNION ALL
SELECT `id`, @sales_id, 'SALE',    -40, 96, 56, DATE_SUB(NOW(), INTERVAL 14 DAY) FROM `parts` WHERE `sku` = 'DSL-ISU-003' AND @tx_exists = 0
UNION ALL
SELECT `id`, @sales_id, 'SALE',    -38, 56, 18, DATE_SUB(NOW(), INTERVAL 2 DAY)  FROM `parts` WHERE `sku` = 'DSL-ISU-003' AND @tx_exists = 0;

-- Fast-Moving: SPK-NGK-004 (72 units sold in 30d)
INSERT INTO `stock_transactions` (`part_id`, `user_id`, `tx_type`, `qty_change`, `stock_before`, `stock_after`, `created_at`)
SELECT `id`, @inv_id,   'RESTOCK',  65, 32, 97, DATE_SUB(NOW(), INTERVAL 24 DAY) FROM `parts` WHERE `sku` = 'SPK-NGK-004' AND @tx_exists = 0
UNION ALL
SELECT `id`, @sales_id, 'SALE',    -42, 97, 55, DATE_SUB(NOW(), INTERVAL 12 DAY) FROM `parts` WHERE `sku` = 'SPK-NGK-004' AND @tx_exists = 0
UNION ALL
SELECT `id`, @sales_id, 'SALE',    -30, 55, 25, DATE_SUB(NOW(), INTERVAL 1 DAY)  FROM `parts` WHERE `sku` = 'SPK-NGK-004' AND @tx_exists = 0;

-- Fast-Moving: WIP-BSH-006 (60 units sold in 30d)
INSERT INTO `stock_transactions` (`part_id`, `user_id`, `tx_type`, `qty_change`, `stock_before`, `stock_after`, `created_at`)
SELECT `id`, @sales_id, 'SALE', -35, 80, 45, DATE_SUB(NOW(), INTERVAL 16 DAY) FROM `parts` WHERE `sku` = 'WIP-BSH-006' AND @tx_exists = 0
UNION ALL
SELECT `id`, @sales_id, 'SALE', -25, 45, 20, DATE_SUB(NOW(), INTERVAL 3 DAY)  FROM `parts` WHERE `sku` = 'WIP-BSH-006' AND @tx_exists = 0;

-- Fast-Moving: AIR-TOY-008 (52 units sold in 30d)
INSERT INTO `stock_transactions` (`part_id`, `user_id`, `tx_type`, `qty_change`, `stock_before`, `stock_after`, `created_at`)
SELECT `id`, @sales_id, 'SALE', -30, 96, 66, DATE_SUB(NOW(), INTERVAL 18 DAY) FROM `parts` WHERE `sku` = 'AIR-TOY-008' AND @tx_exists = 0
UNION ALL
SELECT `id`, @sales_id, 'SALE', -22, 66, 44, DATE_SUB(NOW(), INTERVAL 4 DAY)  FROM `parts` WHERE `sku` = 'AIR-TOY-008' AND @tx_exists = 0;

-- Fast-Moving: BRK-HON-002 (44 units sold in 30d)
INSERT INTO `stock_transactions` (`part_id`, `user_id`, `tx_type`, `qty_change`, `stock_before`, `stock_after`, `created_at`)
SELECT `id`, @sales_id, 'SALE', -24, 50, 26, DATE_SUB(NOW(), INTERVAL 15 DAY) FROM `parts` WHERE `sku` = 'BRK-HON-002' AND @tx_exists = 0
UNION ALL
SELECT `id`, @sales_id, 'SALE', -20, 26,  6, NOW()                             FROM `parts` WHERE `sku` = 'BRK-HON-002' AND @tx_exists = 0;

-- Medium-Moving: BAT-GS-007 (22 units) & BLT-TOY-005 (18 units)
INSERT INTO `stock_transactions` (`part_id`, `user_id`, `tx_type`, `qty_change`, `stock_before`, `stock_after`, `created_at`)
SELECT `id`, @sales_id, 'SALE', -22, 33, 11, DATE_SUB(NOW(), INTERVAL 9 DAY)  FROM `parts` WHERE `sku` = 'BAT-GS-007' AND @tx_exists = 0
UNION ALL
SELECT `id`, @sales_id, 'SALE', -18, 23,  5, DATE_SUB(NOW(), INTERVAL 6 DAY)  FROM `parts` WHERE `sku` = 'BLT-TOY-005' AND @tx_exists = 0;

-- Slow-Moving: SHK-KYB-009 (6), RAD-NSN-011 (4), ALT-DEN-010 (3), CMP-DEN-012 (2)
INSERT INTO `stock_transactions` (`part_id`, `user_id`, `tx_type`, `qty_change`, `stock_before`, `stock_after`, `created_at`)
SELECT `id`, @sales_id, 'SALE', -6, 22, 16, DATE_SUB(NOW(), INTERVAL 19 DAY) FROM `parts` WHERE `sku` = 'SHK-KYB-009' AND @tx_exists = 0
UNION ALL
SELECT `id`, @sales_id, 'SALE', -4, 16, 12, DATE_SUB(NOW(), INTERVAL 21 DAY) FROM `parts` WHERE `sku` = 'RAD-NSN-011' AND @tx_exists = 0
UNION ALL
SELECT `id`, @sales_id, 'SALE', -3, 13, 10, DATE_SUB(NOW(), INTERVAL 22 DAY) FROM `parts` WHERE `sku` = 'ALT-DEN-010' AND @tx_exists = 0
UNION ALL
SELECT `id`, @sales_id, 'SALE', -2, 11,  9, DATE_SUB(NOW(), INTERVAL 23 DAY) FROM `parts` WHERE `sku` = 'CMP-DEN-012' AND @tx_exists = 0;
