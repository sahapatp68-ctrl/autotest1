const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.JWT_SECRET = 'test-secret-for-http-integration';
process.env.NODE_ENV = 'test';

const app = require('../src/app');
const { signToken } = require('../src/middleware/auth.middleware');

describe('Express HTTP Routing, Auth & RBAC Integration', () => {
  let server;
  let baseUrl;

  before(async () => {
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('GET /api/health returns 200 OK', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.success, true);
  });

  it('blocks unauthenticated access to /api/parts with 401', async () => {
    const res = await fetch(`${baseUrl}/api/parts`);
    assert.equal(res.status, 401);
  });

  it('enforces RBAC: blocks sales from /api/analytics/movement and /api/transactions/restock with 403', async () => {
    const salesToken = signToken({ id: 3, username: 'sales', role: 'sales', full_name: 'Sales' });

    const analyticsRes = await fetch(`${baseUrl}/api/analytics/movement`, {
      headers: { Authorization: `Bearer ${salesToken}` },
    });
    assert.equal(analyticsRes.status, 403);

    const restockRes = await fetch(`${baseUrl}/api/transactions/restock`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${salesToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ part_id: 1, qty: 10 }),
    });
    assert.equal(restockRes.status, 403);
  });

  it('enforces RBAC: blocks inventory from /api/transactions/sale and /api/users with 403', async () => {
    const invToken = signToken({ id: 2, username: 'inventory', role: 'inventory', full_name: 'Inventory' });

    const saleRes = await fetch(`${baseUrl}/api/transactions/sale`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${invToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ part_id: 1, qty: 1 }),
    });
    assert.equal(saleRes.status, 403);

    const usersRes = await fetch(`${baseUrl}/api/users`, {
      headers: { Authorization: `Bearer ${invToken}` },
    });
    assert.equal(usersRes.status, 403);
  });

  it('validates bad payloads on POST /api/transactions/sale before hitting DB', async () => {
    const salesToken = signToken({ id: 3, username: 'sales', role: 'sales', full_name: 'Sales' });

    const res = await fetch(`${baseUrl}/api/transactions/sale`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${salesToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ part_id: 1, qty: -5 }),
    });
    assert.equal(res.status, 400);
  });

  it('serves static Argon frontend pages (/login.html and /argon-dashboard.html)', async () => {
    const loginRes = await fetch(`${baseUrl}/login.html`);
    assert.equal(loginRes.status, 200);
    assert.match(await loginRes.text(), /Smart AutoParts ROP/);

    const dashRes = await fetch(`${baseUrl}/argon-dashboard.html`);
    assert.equal(dashRes.status, 200);
    assert.match(await dashRes.text(), /AutoParts ROP/);
  });
});
