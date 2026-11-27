require('dotenv').config();

const mysql = require('mysql2/promise');
const { getDbConnectionOptions } = require('../config/db');
const { hashPassword } = require('../utils/password');
const { calculateROP } = require('../utils/rop');

const DEFAULT_USERS = [
  {
    username: 'admin',
    password: 'admin1234',
    role: 'admin',
    full_name: 'สมชาย กิจเจริญ (เจ้าของร้าน)',
  },
  {
    username: 'inventory',
    password: 'inv1234',
    role: 'inventory',
    full_name: 'วิชัย คลังสิน (เจ้าหน้าที่คลัง)',
  },
  {
    username: 'sales',
    password: 'sales1234',
    role: 'sales',
    full_name: 'พิมพ์ชนก ขายดี (พนักงานขาย)',
  },
];

const SAMPLE_PARTS = [
  {
    sku: 'OIL-TOY-001',
    part_name: 'กรองน้ำมันเครื่องแท้ (Oil Filter)',
    car_model: 'Toyota Vios / Yaris / Altis',
    rack_location: 'A1-01',
    cost_price: 120.0,
    sale_price: 220.0,
    stock_qty: 14,
    avg_daily_demand: 4.5,
    lead_time_days: 4,
    safety_stock: 10,
  },
  {
    sku: 'BRK-HON-002',
    part_name: 'ผ้าเบรกหน้าเซรามิก (Front Ceramic Brake Pad)',
    car_model: 'Honda Civic FC / FE',
    rack_location: 'A1-04',
    cost_price: 850.0,
    sale_price: 1450.0,
    stock_qty: 6,
    avg_daily_demand: 1.8,
    lead_time_days: 5,
    safety_stock: 5,
  },
  {
    sku: 'AIR-ISU-003',
    part_name: 'กรองอากาศเครื่องยนต์ (Engine Air Filter)',
    car_model: 'Isuzu D-Max 1.9 / 3.0',
    rack_location: 'A2-02',
    cost_price: 180.0,
    sale_price: 350.0,
    stock_qty: 42,
    avg_daily_demand: 3.0,
    lead_time_days: 4,
    safety_stock: 8,
  },
  {
    sku: 'SPK-NGK-004',
    part_name: 'หัวเทียนอิริเดียม NGK (Iridium Spark Plug)',
    car_model: 'Honda City / Jazz / Mazda 2',
    rack_location: 'B1-01',
    cost_price: 210.0,
    sale_price: 380.0,
    stock_qty: 12,
    avg_daily_demand: 5.2,
    lead_time_days: 3,
    safety_stock: 8,
  },
  {
    sku: 'BLT-TOY-005',
    part_name: 'สายพานหน้าเครื่อง (Serpentine Belt)',
    car_model: 'Toyota Hilux Revo / Fortuner',
    rack_location: 'B1-05',
    cost_price: 390.0,
    sale_price: 690.0,
    stock_qty: 5,
    avg_daily_demand: 1.2,
    lead_time_days: 5,
    safety_stock: 4,
  },
  {
    sku: 'SHK-KYB-006',
    part_name: 'โช้คอัพหน้า KYB New SR (Front Shock Absorber)',
    car_model: 'Toyota Corolla Altis 2014-2022',
    rack_location: 'C1-03',
    cost_price: 1950.0,
    sale_price: 3150.0,
    stock_qty: 18,
    avg_daily_demand: 0.4,
    lead_time_days: 7,
    safety_stock: 3,
  },
  {
    sku: 'ALT-DEN-007',
    part_name: 'ไดชาร์จ Denso 12V 90A (Alternator)',
    car_model: 'Mitsubishi Triton / Pajero Sport',
    rack_location: 'C2-01',
    cost_price: 3600.0,
    sale_price: 5400.0,
    stock_qty: 9,
    avg_daily_demand: 0.15,
    lead_time_days: 10,
    safety_stock: 2,
  },
  {
    sku: 'RAD-NSN-008',
    part_name: 'หม้อน้ำอลูมิเนียม (Aluminum Radiator)',
    car_model: 'Nissan Almera / March',
    rack_location: 'D1-02',
    cost_price: 1650.0,
    sale_price: 2750.0,
    stock_qty: 11,
    avg_daily_demand: 0.25,
    lead_time_days: 7,
    safety_stock: 2,
  },
  {
    sku: 'WIP-BSH-009',
    part_name: 'ใบปัดน้ำฝน Bosch AeroTwin 24"/14"',
    car_model: 'Universal / Toyota / Honda',
    rack_location: 'A3-01',
    cost_price: 240.0,
    sale_price: 450.0,
    stock_qty: 8,
    avg_daily_demand: 3.5,
    lead_time_days: 3,
    safety_stock: 6,
  },
  {
    sku: 'BAT-GS-010',
    part_name: 'แบตเตอรี่แห้ง GS MF 65Ah (12V)',
    car_model: 'Isuzu D-Max / Toyota Revo',
    rack_location: 'E1-01',
    cost_price: 1850.0,
    sale_price: 2650.0,
    stock_qty: 4,
    avg_daily_demand: 1.6,
    lead_time_days: 4,
    safety_stock: 4,
  },
];

// Historical 30-day sales volumes for Fast/Slow Moving chart
const HISTORICAL_SALES_BY_SKU = {
  'SPK-NGK-004': [20, 18, 22, 16, 14], // 90 units (Fast)
  'OIL-TOY-001': [18, 15, 16, 12, 11], // 72 units (Fast)
  'WIP-BSH-009': [14, 12, 15, 10, 9],  // 60 units (Fast)
  'AIR-ISU-003': [10, 12, 11, 8, 9],   // 50 units (Fast)
  'BRK-HON-002': [6, 5, 4, 5, 4],      // 24 units (Medium)
  'BAT-GS-010': [4, 5, 4, 3, 4],       // 20 units (Medium)
  'BLT-TOY-005': [3, 4, 3, 2, 2],      // 14 units (Medium)
  'SHK-KYB-006': [2, 2, 1],            // 5 units (Slow)
  'RAD-NSN-008': [2, 1],               // 3 units (Slow)
  'ALT-DEN-007': [1, 1],               // 2 units (Slow)
};

async function runSeed() {
  const conn = await mysql.createConnection(getDbConnectionOptions());

  try {
    console.log('[Seed] Seeding default users with Argon2id hashes...');
    for (const u of DEFAULT_USERS) {
      const hash = await hashPassword(u.password);
      await conn.execute(
        `INSERT INTO users (username, password_hash, role, full_name)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           password_hash = VALUES(password_hash),
           role = VALUES(role),
           full_name = VALUES(full_name)`,
        [u.username, hash, u.role, u.full_name]
      );
      console.log(`  - User ready: ${u.username} (${u.role}) / password: ${u.password}`);
    }

    console.log('[Seed] Seeding sample automotive parts...');
    for (const p of SAMPLE_PARTS) {
      const rop = calculateROP(p.avg_daily_demand, p.lead_time_days, p.safety_stock);
      await conn.execute(
        `INSERT IGNORE INTO parts
          (sku, part_name, car_model, rack_location, cost_price, sale_price, stock_qty, avg_daily_demand, lead_time_days, safety_stock, rop)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          p.sku,
          p.part_name,
          p.car_model,
          p.rack_location,
          p.cost_price,
          p.sale_price,
          p.stock_qty,
          p.avg_daily_demand,
          p.lead_time_days,
          p.safety_stock,
          rop,
        ]
      );
    }

    // Seed sample stock_transactions only if table is empty
    const [[{ txCount }]] = await conn.execute('SELECT COUNT(*) AS txCount FROM stock_transactions');
    if (txCount === 0) {
      console.log('[Seed] Seeding sample 30-day stock_transactions for analytics...');
      const [users] = await conn.execute('SELECT id, role FROM users');
      const salesUser = users.find((u) => u.role === 'sales') || users[0];
      const invUser = users.find((u) => u.role === 'inventory') || users[0];

      const [parts] = await conn.execute('SELECT id, sku, stock_qty FROM parts');

      for (const part of parts) {
        const salesSeries = HISTORICAL_SALES_BY_SKU[part.sku] || [];
        if (salesSeries.length === 0) continue;

        const totalSold = salesSeries.reduce((a, b) => a + b, 0);
        let runningStock = Number(part.stock_qty) + totalSold;

        // Initial restock 28 days ago
        const initialBefore = Math.max(0, runningStock - totalSold);
        await conn.execute(
          `INSERT INTO stock_transactions
            (part_id, user_id, tx_type, qty_change, stock_before, stock_after, created_at)
           VALUES (?, ?, 'RESTOCK', ?, ?, ?, DATE_SUB(NOW(), INTERVAL 28 DAY))`,
          [part.id, invUser.id, totalSold, initialBefore, runningStock]
        );

        // Spread SALE events over the past 25 days (including today for top items)
        for (let i = 0; i < salesSeries.length; i += 1) {
          const qty = salesSeries[i];
          const daysAgo = i === salesSeries.length - 1 && totalSold >= 50
            ? 0
            : Math.max(1, 24 - i * 5);
          const before = runningStock;
          const after = Math.max(0, before - qty);
          runningStock = after;

          await conn.execute(
            `INSERT INTO stock_transactions
              (part_id, user_id, tx_type, qty_change, stock_before, stock_after, created_at)
             VALUES (?, ?, 'SALE', ?, ?, ?, DATE_SUB(NOW(), INTERVAL ? DAY))`,
            [part.id, salesUser.id, -qty, before, after, daysAgo]
          );
        }
      }
      console.log('[Seed] Historical stock transactions created.');
    } else {
      console.log(`[Seed] stock_transactions already has ${txCount} records, skipping history seed.`);
    }

    console.log('[Seed] Done! Database is ready.');
  } finally {
    await conn.end();
  }
}

runSeed().catch((err) => {
  console.error('[Seed Error]', err.message);
  process.exit(1);
});
