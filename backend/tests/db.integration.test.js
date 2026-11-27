const path = require('node:path');
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
process.env.NODE_ENV = 'test';

const app = require('../src/app');
const { pool, testConnection } = require('../src/config/db');

describe('MySQL End-to-End API Integration (smart_autoparts_db)', () => {
  let server;
  let baseUrl;
  let dbAvailable = false;
  let adminToken;
  let salesToken;
  let inventoryToken;

  before(async () => {
    try {
      await testConnection();
      dbAvailable = true;
    } catch {
      dbAvailable = false;
      return;
    }
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await pool.end();
  });

  it('logs in seeded admin, inventory, and sales accounts with Argon2id', async (t) => {
    if (!dbAvailable) return t.skip('MySQL not reachable');
    const creds = [
      ['admin', 'admin1234', 'admin'],
      ['inventory', 'inv1234', 'inventory'],
      ['sales', 'sales1234', 'sales'],
    ];

    const tokens = {};
    for (const [username, password, expectedRole] of creds) {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const body = await res.json();
      assert.equal(res.status, 200, `Login failed for ${username}: ${body.message}`);
      assert.equal(body.success, true);
      assert.equal(body.user.role, expectedRole);
      assert.ok(body.token);
      tokens[expectedRole] = body.token;
    }

    adminToken = tokens.admin;
    inventoryToken = tokens.inventory;
    salesToken = tokens.sales;
  });

  it('GET /api/parts returns all parts including healthy stock (stock_qty > rop) without MySQL unsigned overflow', async (t) => {
    if (!dbAvailable) return t.skip('MySQL not reachable');
    const res = await fetch(`${baseUrl}/api/parts`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const body = await res.json();

    assert.equal(res.status, 200, `Expected 200 but got ${res.status}: ${body.message}`);
    assert.equal(body.success, true);
    assert.ok(body.count >= 12, `Expected at least 12 seeded parts, got ${body.count}`);
    assert.ok(body.data.some((p) => p.stock_qty > p.rop), 'Should include healthy stock items where stock_qty > rop');
    assert.ok(body.data.some((p) => p.is_rop_alert === true), 'Should include ROP alert items');
    assert.equal(typeof body.data[0].cost_price, 'number', 'Admin must see cost_price');
  });

  it('GET /api/parts filters by search and alertOnly accurately', async (t) => {
    if (!dbAvailable) return t.skip('MySQL not reachable');
    const searchRes = await fetch(`${baseUrl}/api/parts?search=Toyota`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const searchBody = await searchRes.json();
    assert.equal(searchRes.status, 200);
    assert.ok(searchBody.count > 0);
    assert.ok(
      searchBody.data.every(
        (p) =>
          p.sku.toLowerCase().includes('toyota') ||
          p.part_name.toLowerCase().includes('toyota') ||
          p.car_model.toLowerCase().includes('toyota')
      )
    );

    const alertRes = await fetch(`${baseUrl}/api/parts?alertOnly=true`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const alertBody = await alertRes.json();
    assert.equal(alertRes.status, 200);
    assert.ok(alertBody.count > 0);
    assert.ok(alertBody.data.every((p) => p.stock_qty <= p.rop));
  });

  it('GET /api/parts strips cost_price for sales and inventory roles', async (t) => {
    if (!dbAvailable) return t.skip('MySQL not reachable');
    for (const [role, token] of [
      ['sales', salesToken],
      ['inventory', inventoryToken],
    ]) {
      const res = await fetch(`${baseUrl}/api/parts`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await res.json();
      assert.equal(res.status, 200, `${role} should be able to list parts`);
      assert.ok(body.count >= 12);
      for (const part of body.data) {
        assert.equal('cost_price' in part, false, `${role} must never receive cost_price`);
      }
    }
  });

  it('GET /api/reports/dashboard returns KPIs and hides total_cost_value from sales', async (t) => {
    if (!dbAvailable) return t.skip('MySQL not reachable');
    const adminRes = await fetch(`${baseUrl}/api/reports/dashboard`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const adminBody = await adminRes.json();
    assert.equal(adminRes.status, 200);
    assert.ok(adminBody.kpis.total_skus >= 12);
    assert.equal(typeof adminBody.kpis.total_cost_value, 'number');

    const salesRes = await fetch(`${baseUrl}/api/reports/dashboard`, {
      headers: { Authorization: `Bearer ${salesToken}` },
    });
    const salesBody = await salesRes.json();
    assert.equal(salesRes.status, 200);
    assert.equal('total_cost_value' in salesBody.kpis, false);
    assert.equal('estimated_stock_margin' in salesBody.kpis, false);
  });

  it('GET /api/analytics/movement, /api/transactions, and /api/users return real MySQL rows', async (t) => {
    if (!dbAvailable) return t.skip('MySQL not reachable');
    const movRes = await fetch(`${baseUrl}/api/analytics/movement?days=30`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const movBody = await movRes.json();
    assert.equal(movRes.status, 200);
    assert.ok(movBody.data.length >= 12);
    assert.ok(movBody.summary.total_units_sold > 0);

    const txRes = await fetch(`${baseUrl}/api/transactions?limit=10`, {
      headers: { Authorization: `Bearer ${salesToken}` },
    });
    const txBody = await txRes.json();
    assert.equal(txRes.status, 200);
    assert.ok(txBody.count > 0);
    assert.ok(txBody.data.every((tx) => tx.tx_type === 'SALE'), 'Sales role should only see SALE transactions');

    const usersRes = await fetch(`${baseUrl}/api/users`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const usersBody = await usersRes.json();
    assert.equal(usersRes.status, 200);
    assert.ok(usersBody.count >= 3);
  });

  it('executes full mutating lifecycle (POST/PUT/PATCH part, atomic SALE + ROP alert + 409 rollback, RESTOCK) and cleans up', async (t) => {
    if (!dbAvailable) return t.skip('MySQL not reachable');
    const testSku = `TEST-E2E-${Date.now()}`;
    let createdPartId = null;

    try {
      // 1. POST /api/parts (admin)
      const createRes = await fetch(`${baseUrl}/api/parts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          sku: testSku,
          part_name: 'อะไหล่ทดสอบ E2E',
          car_model: 'Test Car 2026',
          rack_location: 'Z9-99',
          cost_price: 100,
          sale_price: 250,
          stock_qty: 12,
          avg_daily_demand: 2,
          lead_time_days: 3,
          safety_stock: 2,
        }),
      });
      const createBody = await createRes.json();
      assert.equal(createRes.status, 201, `Create part failed: ${createBody.message}`);
      createdPartId = createBody.data.id;
      assert.equal(createBody.data.rop, 8); // ceil(2*3 + 2) = 8

      // 2. PUT /api/parts/:id (admin)
      const updateRes = await fetch(`${baseUrl}/api/parts/${createdPartId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ sale_price: 300, lead_time_days: 4 }),
      });
      const updateBody = await updateRes.json();
      assert.equal(updateRes.status, 200);
      assert.equal(updateBody.data.sale_price, 300);
      assert.equal(updateBody.data.rop, 10); // ceil(2*4 + 2) = 10

      // 3. PATCH /api/parts/:id/lead-time (inventory) -> cost_price stripped
      const ltRes = await fetch(`${baseUrl}/api/parts/${createdPartId}/lead-time`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${inventoryToken}`,
        },
        body: JSON.stringify({ lead_time_days: 3, rack_location: 'Z9-98' }),
      });
      const ltBody = await ltRes.json();
      assert.equal(ltRes.status, 200);
      assert.equal(ltBody.data.rop, 8);
      assert.equal(ltBody.data.rack_location, 'Z9-98');
      assert.equal('cost_price' in ltBody.data, false);

      // 4. POST /api/transactions/sale (sales) -> deducts 5 (12 -> 7 <= rop 8) triggers ROP alert
      const saleRes = await fetch(`${baseUrl}/api/transactions/sale`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${salesToken}`,
        },
        body: JSON.stringify({ items: [{ part_id: createdPartId, qty: 5 }] }),
      });
      const saleBody = await saleRes.json();
      assert.equal(saleRes.status, 201, `Sale failed: ${saleBody.message}`);
      assert.equal(saleBody.alert, true);
      assert.equal(saleBody.stock_before, 12);
      assert.equal(saleBody.stock_after, 7);
      assert.equal(saleBody.summary.grand_total, 1500);
      assert.equal(saleBody.summary.rop_alerts_triggered, 1);
      assert.equal('cost_price' in saleBody.items[0].part, false);

      // 5. Oversell triggers 409 and rolls back cleanly (stock stays 7)
      const oversellRes = await fetch(`${baseUrl}/api/transactions/sale`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${salesToken}`,
        },
        body: JSON.stringify({ part_id: createdPartId, qty: 99 }),
      });
      assert.equal(oversellRes.status, 409);

      // 6. POST /api/transactions/restock (inventory) -> adds 10 (7 -> 17 > rop 8) clears alert
      const restockRes = await fetch(`${baseUrl}/api/transactions/restock`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${inventoryToken}`,
        },
        body: JSON.stringify({ part_id: createdPartId, qty: 10 }),
      });
      const restockBody = await restockRes.json();
      assert.equal(restockRes.status, 201, `Restock failed: ${restockBody.message}`);
      assert.equal(restockBody.alert, false);
      assert.equal(restockBody.transaction.stock_before, 7);
      assert.equal(restockBody.transaction.stock_after, 17);
      assert.equal('cost_price' in restockBody.part, false);

      // 7. DELETE /api/parts/:id should return 409 while stock_transactions reference it
      const delRefRes = await fetch(`${baseUrl}/api/parts/${createdPartId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(delRefRes.status, 409);
    } finally {
      if (createdPartId) {
        await pool.execute('DELETE FROM stock_transactions WHERE part_id = ?', [createdPartId]);
        await pool.execute('DELETE FROM parts WHERE id = ?', [createdPartId]);
      }
    }
  });
});
