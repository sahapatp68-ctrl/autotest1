const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'test-secret-for-unit-tests-only';
process.env.NODE_ENV = 'test';

const { calculateROP, evaluateRopAlert, sanitizePartForRole } = require('../src/utils/rop');
const { hashPassword, verifyPassword } = require('../src/utils/password');
const { signToken, authenticateJWT } = require('../src/middleware/auth.middleware');
const { authorizeRoles, stripCostPriceDeep } = require('../src/middleware/rbac.middleware');

describe('ROP Calculation & Alert Evaluation', () => {
  it('computes ROP = Math.ceil((avgDailyDemand * leadTime) + safetyStock)', () => {
    assert.equal(calculateROP(4.5, 4, 10), 28);
    assert.equal(calculateROP(5.2, 3, 8), 24);
    assert.equal(calculateROP(0.15, 10, 2), 4);
    assert.equal(calculateROP(0, 5, 3), 3);
  });

  it('triggers ROP alert when stock_qty <= rop', () => {
    const low = evaluateRopAlert({
      sku: 'OIL-TOY-001',
      stock_qty: 14,
      avg_daily_demand: 4.5,
      lead_time_days: 4,
      safety_stock: 10,
      rop: 28,
    });
    assert.equal(low.is_rop_alert, true);
    assert.equal(low.alert_level, 'ROP_ALERT');
    assert.equal(low.rop_deficit, 14);
    assert.ok(low.recommended_order_qty > 0);

    const healthy = evaluateRopAlert({
      sku: 'AIR-ISU-003',
      stock_qty: 42,
      avg_daily_demand: 3,
      lead_time_days: 4,
      safety_stock: 8,
      rop: 20,
    });
    assert.equal(healthy.is_rop_alert, false);
    assert.equal(healthy.alert_level, 'NORMAL');
  });

  it('hides cost_price for sales and non-admin roles', () => {
    const rawPart = {
      id: 1,
      sku: 'OIL-TOY-001',
      cost_price: 120,
      sale_price: 220,
      stock_qty: 14,
      avg_daily_demand: 4.5,
      lead_time_days: 4,
      safety_stock: 10,
      rop: 28,
    };

    const forSales = sanitizePartForRole(rawPart, 'sales');
    assert.equal('cost_price' in forSales, false);
    assert.equal(forSales.sale_price, 220);

    const forAdmin = sanitizePartForRole(rawPart, 'admin');
    assert.equal(forAdmin.cost_price, 120);
  });
});

describe('Argon2id Password Hashing', () => {
  it('hashes with Argon2id and verifies matching/non-matching passwords', async () => {
    const hash = await hashPassword('admin1234');
    assert.ok(hash.startsWith('$argon2id$'), `Expected $argon2id$ hash, got: ${hash}`);
    assert.equal(await verifyPassword(hash, 'admin1234'), true);
    assert.equal(await verifyPassword(hash, 'wrong-password'), false);
  });
});

describe('JWT ({ userId, role }) & RBAC Middleware', () => {
  it('issues JWT with { userId, role }, enforces authorizeRoles, and strips cost_price for non-admin', () => {
    const token = signToken({ id: 3, username: 'sales', role: 'sales', full_name: 'Sales User' });
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    assert.equal(decoded.userId, 3);
    assert.equal(decoded.role, 'sales');

    const req = { headers: { authorization: `Bearer ${token}` } };
    let statusCode = null;
    let sentPayload = null;
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(body) {
        sentPayload = body;
        return body;
      },
    };

    let authNextCalled = false;
    authenticateJWT(req, res, () => {
      authNextCalled = true;
    });
    assert.equal(authNextCalled, true);
    assert.equal(req.user.userId, 3);
    assert.equal(req.user.role, 'sales');

    // Should block sales from admin-only route
    let adminNextCalled = false;
    authorizeRoles('admin')(req, res, () => {
      adminNextCalled = true;
    });
    assert.equal(adminNextCalled, false);
    assert.equal(statusCode, 403);

    // Should allow sales on sales+admin route and strip cost_price recursively from res.json
    let posNextCalled = false;
    authorizeRoles('admin', 'sales')(req, res, () => {
      posNextCalled = true;
    });
    assert.equal(posNextCalled, true);

    res.json({
      success: true,
      data: [{ id: 1, sku: 'OIL-TOY-001', cost_price: 120, sale_price: 220 }],
    });
    assert.equal('cost_price' in sentPayload.data[0], false);
    assert.equal(sentPayload.data[0].sale_price, 220);

    // Verify helper preserves non-cost fields
    const nested = stripCostPriceDeep({ part: { cost_price: 99, sale_price: 150 } });
    assert.deepEqual(nested, { part: { sale_price: 150 } });
  });
});
