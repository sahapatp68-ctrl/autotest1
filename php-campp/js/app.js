// ============================================================================
// Smart AutoParts ROP — CAMPP PHP 8.5 Frontend Controller
// ============================================================================

const state = {
  user: null,
  activeView: 'dashboard',
  parts: [],
  cart: [],
  alertOnly: false,
  users: [],
  dashboardChart: null,
  fastSlowChart: null,
  modals: {},
};

const ROLE_LABELS = {
  admin: { text: 'Admin (เจ้าของร้าน)', cls: 'text-bg-primary' },
  inventory: { text: 'Inventory (เจ้าหน้าที่คลัง)', cls: 'text-bg-warning' },
  sales: { text: 'Sales (พนักงานขาย)', cls: 'text-bg-success' },
};

function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function money(n) {
  return `฿${Number(n || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtDate(iso) {
  if (!iso) return '-';
  return new Date(iso).toLocaleString('th-TH', {
    year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit',
  });
}

function toast(message, type = 'info') {
  const stack = document.getElementById('toastStack');
  const el = document.createElement('div');
  el.className = `argon-toast toast-${type}`;
  el.innerHTML = `<i class="fa-solid fa-circle-info mt-1"></i><div>${esc(message)}</div>`;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s ease';
    setTimeout(() => el.remove(), 260);
  }, 4000);
}

async function initApp() {
  if (!CamppApi.getToken()) {
    window.location.href = 'login.html';
    return;
  }

  try {
    const me = await CamppApi.request('auth.php?action=me');
    state.user = me.user;
    CamppApi.saveSession(CamppApi.getToken(), me.user);
  } catch {
    CamppApi.clearSession();
    window.location.href = 'login.html';
    return;
  }

  state.modals.restock = new bootstrap.Modal(document.getElementById('restockModal'));
  state.modals.part    = new bootstrap.Modal(document.getElementById('partModal'));
  state.modals.user    = new bootstrap.Modal(document.getElementById('userModal'));

  applyRoleUI();
  bindEvents();

  const startView = state.user.role === 'sales' ? 'pos' : 'dashboard';
  await switchView(startView);
}

function applyRoleUI() {
  const { role, full_name, username } = state.user;
  const isAdmin = role === 'admin';
  const meta = ROLE_LABELS[role] || { text: role, cls: 'text-bg-secondary' };

  document.getElementById('userAvatar').textContent = (full_name || username || 'U').charAt(0).toUpperCase();
  document.getElementById('userFullName').textContent = full_name || username;
  document.getElementById('userRoleBadge').innerHTML = `<span class="badge rounded-pill ${meta.cls}">${esc(meta.text)}</span>`;

  document.querySelectorAll('.sidebar-link').forEach((btn) => {
    const allowed = (btn.dataset.roles || '').split(',');
    btn.classList.toggle('d-none', !allowed.includes(role));
  });

  // Hide cost_price columns strictly for non-admin (sales & inventory)
  document.getElementById('posCostTh').classList.toggle('d-none', !isAdmin);
  document.getElementById('invCostTh').classList.toggle('d-none', !isAdmin);
  document.getElementById('addPartBtn').classList.toggle('d-none', !isAdmin);
  document.getElementById('chartDaysSelect').classList.toggle('d-none', !isAdmin);

  if (role === 'sales') {
    document.getElementById('posRoleHint').textContent = 'สิทธิ์ Sales: ซ่อนราคาทุน (cost_price) อัตโนมัติทั้งฝั่ง PHP API และ UI';
    document.getElementById('ropActionTh').classList.add('d-none');
    document.getElementById('txTypeFilter').value = 'SALE';
    document.getElementById('txTypeFilter').disabled = true;
  }
}

function bindEvents() {
  document.querySelectorAll('.sidebar-link').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchView(btn.dataset.view);
      document.getElementById('argonSidebar').classList.remove('open');
      document.getElementById('sidebarBackdrop').classList.remove('show');
    });
  });

  const sidebar = document.getElementById('argonSidebar');
  const backdrop = document.getElementById('sidebarBackdrop');
  document.getElementById('mobileToggleBtn').addEventListener('click', () => {
    sidebar.classList.toggle('open');
    backdrop.classList.toggle('show');
  });
  backdrop.addEventListener('click', () => {
    sidebar.classList.remove('open');
    backdrop.classList.remove('show');
  });

  document.getElementById('logoutBtn').addEventListener('click', () => {
    CamppApi.clearSession();
    window.location.href = 'login.html';
  });

  document.getElementById('refreshAllBtn').addEventListener('click', async () => {
    await loadCurrentView();
    toast('อัปเดตข้อมูลล่าสุดเรียบร้อย', 'success');
  });

  document.getElementById('chartDaysSelect').addEventListener('change', loadDashboard);
  document.getElementById('reportDaysSelect').addEventListener('change', loadFastSlow);

  let posTimer = null;
  document.getElementById('posSearchInput').addEventListener('input', (e) => {
    clearTimeout(posTimer);
    posTimer = setTimeout(() => loadParts(e.target.value, false, 'pos'), 200);
  });
  document.getElementById('clearCartBtn').addEventListener('click', () => {
    state.cart = [];
    renderCart();
  });
  document.getElementById('checkoutBtn').addEventListener('click', handleCheckout);

  let invTimer = null;
  document.getElementById('invSearchInput').addEventListener('input', (e) => {
    clearTimeout(invTimer);
    invTimer = setTimeout(() => loadParts(e.target.value, state.alertOnly, 'inventory'), 200);
  });
  document.getElementById('filterAlertOnlyBtn').addEventListener('click', (e) => {
    state.alertOnly = !state.alertOnly;
    e.currentTarget.classList.toggle('btn-danger', state.alertOnly);
    e.currentTarget.classList.toggle('btn-outline-danger', !state.alertOnly);
    loadParts(document.getElementById('invSearchInput').value, state.alertOnly, 'inventory');
  });

  document.getElementById('addPartBtn').addEventListener('click', () => openPartModal(null));
  document.getElementById('txTypeFilter').addEventListener('change', loadTransactions);
  document.getElementById('addUserBtn').addEventListener('click', () => openUserModal(null));

  document.getElementById('restockForm').addEventListener('submit', handleRestockSubmit);
  document.getElementById('partForm').addEventListener('submit', handlePartSubmit);
  document.getElementById('userForm').addEventListener('submit', handleUserSubmit);
}

async function switchView(view) {
  state.activeView = view;
  document.querySelectorAll('.sidebar-link').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  document.querySelectorAll('.view-section').forEach((s) => s.classList.toggle('d-none', s.id !== `view-${view}`));
  await loadCurrentView();
}

async function loadCurrentView() {
  try {
    if (state.activeView === 'dashboard') await loadDashboard();
    else if (state.activeView === 'pos') { await loadParts(document.getElementById('posSearchInput').value, false, 'pos'); renderCart(); }
    else if (state.activeView === 'inventory') await loadParts(document.getElementById('invSearchInput').value, state.alertOnly, 'inventory');
    else if (state.activeView === 'fastslow') await loadFastSlow();
    else if (state.activeView === 'transactions') await loadTransactions();
    else if (state.activeView === 'users') await loadUsers();
  } catch (err) {
    toast(err.message, 'danger');
  }
}

// ----------------------------------------------------------------------------
// Dashboard
// ----------------------------------------------------------------------------
async function loadDashboard() {
  const isAdmin = state.user.role === 'admin';
  const days = document.getElementById('chartDaysSelect').value || '30';

  const [dash, second] = await Promise.all([
    CamppApi.request('analytics.php?action=dashboard'),
    isAdmin ? CamppApi.request(`analytics.php?action=movement&days=${days}`) : CamppApi.request('parts.php'),
  ]);

  const badge = document.getElementById('navRopBadge');
  badge.textContent = dash.kpis.rop_alert_count;
  badge.classList.toggle('d-none', dash.kpis.rop_alert_count <= 0);

  renderKpis(dash.kpis);
  renderRopAlerts(dash.rop_alerts);

  if (isAdmin) {
    renderMovementChart('dashboardChartCanvas', second, 'dashboardChart');
    document.getElementById('chartLegendNote').innerHTML =
      `Fast-Moving: <strong>${second.summary.fast_count} SKU</strong> (${second.summary.fast_units_sold} ชิ้น) • Slow-Moving: <strong>${second.summary.slow_count} SKU</strong> (${second.summary.slow_units_sold} ชิ้น)`;
  } else {
    document.getElementById('dashboardChartTitle').textContent = 'สต็อกคงเหลือเทียบจุดสั่งซื้อซ้ำ (ROP)';
    document.getElementById('dashboardChartSub').textContent = '8 รายการสำคัญที่ควรติดตาม';
    renderStockVsRopChart('dashboardChartCanvas', second.data.slice(0, 8));
  }
}

function renderKpis(k) {
  const isAdmin = state.user.role === 'admin';
  const fourth = isAdmin
    ? `<div class="kpi-label">มูลค่าสต็อกราคาทุน (Admin)</div>
       <div class="kpi-value">${money(k.total_cost_value)}</div>
       <div class="small text-success mt-1">กำไรคาดการณ์ ${money(k.estimated_stock_margin)}</div>`
    : `<div class="kpi-label">มูลค่าสต็อกราคาขาย</div>
       <div class="kpi-value">${money(k.total_retail_value)}</div>
       <div class="small text-muted mt-1">ขาย 30 วัน: ${k.units_sold_30d} ชิ้น</div>`;

  document.getElementById('kpiGrid').innerHTML = `
    <div class="col-12 col-sm-6 col-xl-3"><div class="kpi-card d-flex justify-content-between">
      <div><div class="kpi-label">รายการอะไหล่ทั้งหมด</div><div class="kpi-value">${k.total_skus} SKU</div><div class="small text-muted mt-1">คงเหลือรวม ${k.total_stock_units} ชิ้น</div></div>
      <div class="kpi-icon-circle icon-navy"><i class="fa-solid fa-boxes-stacked"></i></div>
    </div></div>
    <div class="col-12 col-sm-6 col-xl-3"><div class="kpi-card kpi-alert-border d-flex justify-content-between">
      <div><div class="kpi-label">แจ้งเตือนจุดสั่งซื้อซ้ำ (ROP)</div><div class="kpi-value text-danger">${k.rop_alert_count} รายการ</div><div class="small text-danger mt-1">หมดสต็อก ${k.out_of_stock_count} รายการ</div></div>
      <div class="kpi-icon-circle icon-danger"><i class="fa-solid fa-bell"></i></div>
    </div></div>
    <div class="col-12 col-sm-6 col-xl-3"><div class="kpi-card d-flex justify-content-between">
      <div><div class="kpi-label">ยอดขายวันนี้</div><div class="kpi-value">${money(k.today_revenue)}</div><div class="small text-muted mt-1">ขายออก ${k.today_units_sold} ชิ้น</div></div>
      <div class="kpi-icon-circle icon-success"><i class="fa-solid fa-cash-register"></i></div>
    </div></div>
    <div class="col-12 col-sm-6 col-xl-3"><div class="kpi-card d-flex justify-content-between">
      <div>${fourth}</div>
      <div class="kpi-icon-circle icon-info"><i class="fa-solid fa-coins"></i></div>
    </div></div>
  `;
}

function renderRopAlerts(alerts) {
  const canRestock = state.user.role === 'admin' || state.user.role === 'inventory';
  document.getElementById('ropAlertSummaryBadge').textContent = `${alerts.length} รายการ`;
  const tbody = document.getElementById('ropAlertTableBody');

  if (!alerts.length) {
    tbody.innerHTML = `<tr><td colspan="${canRestock ? 6 : 5}" class="text-center py-4 text-muted">สต็อกทุกรายการอยู่ในเกณฑ์ปกติ</td></tr>`;
    return;
  }

  alerts.forEach((a) => {
    const idx = state.parts.findIndex((x) => x.id === a.id);
    if (idx >= 0) state.parts[idx] = a;
    else state.parts.push(a);
  });

  tbody.innerHTML = alerts.map((p) => `
    <tr class="row-urgent">
      <td><div class="fw-bold font-monospace text-danger">${esc(p.sku)}</div><div class="fw-semibold">${esc(p.part_name)}</div><div class="small text-muted">${esc(p.car_model)}</div></td>
      <td><span class="rack-badge">${esc(p.rack_location)}</span></td>
      <td class="text-end"><span class="status-pill status-urgent">${p.stock_qty} / ROP ${p.rop}</span></td>
      <td class="text-end">${p.lead_time_days} วัน / SS ${p.safety_stock}</td>
      <td class="text-end fw-bold" style="color:#1B365D;">+${p.recommended_order_qty} ชิ้น</td>
      ${canRestock ? `<td class="text-center"><button class="btn btn-sm btn-danger" onclick="window.openRestock(${p.id})">รับเข้า</button></td>` : ''}
    </tr>
  `).join('');
}

function renderMovementChart(canvasId, report, key) {
  const ctx = document.getElementById(canvasId).getContext('2d');
  if (state[key]) state[key].destroy();
  const items = report.data;
  state[key] = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: items.map((i) => i.sku),
      datasets: [{
        label: `ยอดขาย ${report.period_days} วัน (ชิ้น)`,
        data: items.map((i) => i.total_sold_qty),
        backgroundColor: items.map((i) => i.movement_class === 'FAST' ? '#1B365D' : i.movement_class === 'MEDIUM' ? '#0EA5E9' : '#F59E0B'),
        borderRadius: 6,
      }],
    },
    options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true } } },
  });
}

function renderStockVsRopChart(canvasId, parts) {
  const ctx = document.getElementById(canvasId).getContext('2d');
  if (state.dashboardChart) state.dashboardChart.destroy();
  state.dashboardChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: parts.map((p) => p.sku),
      datasets: [
        { label: 'คงเหลือ', data: parts.map((p) => p.stock_qty), backgroundColor: parts.map((p) => p.is_rop_alert ? '#E63946' : '#1B365D'), borderRadius: 5 },
        { label: 'ROP', data: parts.map((p) => p.rop), backgroundColor: 'rgba(245,158,11,0.45)', borderRadius: 5 },
      ],
    },
    options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true } } },
  });
}

// ----------------------------------------------------------------------------
// Parts / POS / Inventory
// ----------------------------------------------------------------------------
async function loadParts(search = '', alertOnly = false, target = 'inventory') {
  const qs = new URLSearchParams();
  if (search.trim()) qs.set('search', search.trim());
  if (alertOnly) qs.set('alertOnly', 'true');
  const res = await CamppApi.request(`parts.php?${qs.toString()}`);
  state.parts = res.data;

  if (target === 'pos') renderPosTable(res.data);
  else renderInventoryTable(res.data);
}

function renderPosTable(parts) {
  const isAdmin = state.user.role === 'admin';
  document.getElementById('posPartsTableBody').innerHTML = parts.map((p) => `
    <tr class="${p.is_rop_alert ? 'row-urgent' : ''}">
      <td><div class="fw-bold font-monospace" style="color:#1B365D;">${esc(p.sku)}</div><div class="fw-semibold">${esc(p.part_name)}</div><div class="small text-muted">${esc(p.car_model)}</div></td>
      <td><span class="rack-badge">${esc(p.rack_location)}</span></td>
      ${isAdmin ? `<td class="text-end text-muted">${money(p.cost_price)}</td>` : ''}
      <td class="text-end fw-bold">${money(p.sale_price)}</td>
      <td class="text-end"><span class="status-pill ${p.is_rop_alert ? 'status-urgent' : 'status-normal'}">${p.stock_qty} ชิ้น</span></td>
      <td class="text-center"><button class="btn btn-sm btn-navy" ${p.stock_qty <= 0 ? 'disabled' : ''} onclick="window.addToCart(${p.id})"><i class="fa-solid fa-cart-plus"></i> ขาย</button></td>
    </tr>
  `).join('');
}

window.addToCart = (id) => {
  const part = state.parts.find((p) => p.id === id);
  if (!part || part.stock_qty <= 0) return;
  const ex = state.cart.find((c) => c.part.id === id);
  if (ex) {
    if (ex.qty >= part.stock_qty) return toast('เกินสต็อกคงเหลือ', 'warning');
    ex.qty += 1;
  } else {
    state.cart.push({ part, qty: 1 });
  }
  renderCart();
};

window.changeQty = (id, delta) => {
  const idx = state.cart.findIndex((c) => c.part.id === id);
  if (idx < 0) return;
  const next = state.cart[idx].qty + delta;
  if (next <= 0) state.cart.splice(idx, 1);
  else if (next <= state.cart[idx].part.stock_qty) state.cart[idx].qty = next;
  renderCart();
};

function renderCart() {
  const el = document.getElementById('posCartList');
  const btn = document.getElementById('checkoutBtn');
  if (!state.cart.length) {
    el.innerHTML = '<div class="text-center py-4 text-muted small">ยังไม่มีสินค้าในตะกร้า</div>';
    document.getElementById('cartTotalQty').textContent = '0 ชิ้น';
    document.getElementById('cartGrandTotal').textContent = money(0);
    btn.disabled = true;
    return;
  }
  let qty = 0; let total = 0;
  el.innerHTML = state.cart.map(({ part, qty: q }) => {
    qty += q; total += part.sale_price * q;
    return `<div class="d-flex justify-content-between align-items-center py-2 border-bottom">
      <div class="me-2" style="min-width:0;"><div class="fw-semibold text-truncate small">${esc(part.part_name)}</div><div class="text-muted" style="font-size:0.74rem;">${esc(part.sku)} • ${money(part.sale_price)}</div></div>
      <div class="d-flex align-items-center gap-2">
        <div class="btn-group btn-group-sm"><button class="btn btn-outline-secondary" onclick="window.changeQty(${part.id},-1)">-</button><button class="btn btn-light fw-bold" disabled>${q}</button><button class="btn btn-outline-secondary" onclick="window.changeQty(${part.id},1)">+</button></div>
      </div>
    </div>`;
  }).join('');
  document.getElementById('cartTotalQty').textContent = `${qty} ชิ้น`;
  document.getElementById('cartGrandTotal').textContent = money(total);
  btn.disabled = false;
}

async function handleCheckout() {
  if (!state.cart.length) return;
  try {
    const res = await CamppApi.request('transactions.php?action=sale', {
      method: 'POST',
      body: JSON.stringify({ items: state.cart.map((c) => ({ part_id: c.part.id, qty: c.qty })) }),
    });
    state.cart = [];
    renderCart();
    toast(res.message, res.alert ? 'warning' : 'success');
    await loadParts(document.getElementById('posSearchInput').value, false, 'pos');
  } catch (err) {
    toast(err.message, 'danger');
  }
}

function renderInventoryTable(parts) {
  const isAdmin = state.user.role === 'admin';
  document.getElementById('inventoryTableBody').innerHTML = parts.map((p) => `
    <tr class="${p.is_rop_alert ? 'row-urgent' : ''}">
      <td><div class="fw-bold font-monospace" style="color:#1B365D;">${esc(p.sku)}</div><div class="fw-semibold">${esc(p.part_name)}</div><div class="small text-muted">${esc(p.car_model)}</div></td>
      <td><span class="rack-badge">${esc(p.rack_location)}</span></td>
      ${isAdmin ? `<td class="text-end">${money(p.cost_price)}</td>` : ''}
      <td class="text-end fw-bold">${money(p.sale_price)}</td>
      <td class="text-end"><strong>${p.stock_qty}</strong> / ${p.rop}</td>
      <td class="text-end">${p.lead_time_days} วัน / SS ${p.safety_stock}</td>
      <td><span class="status-pill ${p.is_rop_alert ? 'status-urgent' : 'status-normal'}">${esc(p.alert_label)}</span></td>
      <td class="text-center" style="white-space:nowrap;">
        <button class="btn btn-sm btn-success" onclick="window.openRestock(${p.id})">รับเข้า</button>
        ${isAdmin ? `<button class="btn btn-sm btn-outline-primary" onclick="window.editPart(${p.id})"><i class="fa-solid fa-pen"></i></button>
        <button class="btn btn-sm btn-outline-danger" onclick="window.deletePart(${p.id})"><i class="fa-solid fa-trash"></i></button>` : ''}
      </td>
    </tr>
  `).join('');
}

window.openRestock = (id) => {
  const p = state.parts.find((x) => x.id === id);
  if (!p) return;
  document.getElementById('restockPartId').value = p.id;
  document.getElementById('restockQty').value = p.recommended_order_qty || 15;
  document.getElementById('restockLeadTime').value = p.lead_time_days;
  document.getElementById('restockSummary').textContent = `${p.sku} - ${p.part_name} (คงเหลือ ${p.stock_qty} / ROP ${p.rop})`;
  state.modals.restock.show();
};

async function handleRestockSubmit(e) {
  e.preventDefault();
  try {
    const res = await CamppApi.request('transactions.php?action=restock', {
      method: 'POST',
      body: JSON.stringify({
        part_id: Number(document.getElementById('restockPartId').value),
        qty: Number(document.getElementById('restockQty').value),
        lead_time_days: document.getElementById('restockLeadTime').value === '' ? null : Number(document.getElementById('restockLeadTime').value),
      }),
    });
    state.modals.restock.hide();
    toast(res.message, 'success');
    await loadCurrentView();
  } catch (err) {
    toast(err.message, 'danger');
  }
}

window.editPart = (id) => {
  const p = state.parts.find((x) => x.id === id);
  if (p) openPartModal(p);
};

function openPartModal(p) {
  const isEdit = Boolean(p);
  document.getElementById('partModalTitle').textContent = isEdit ? 'แก้ไขอะไหล่ & พารามิเตอร์ ROP' : 'เพิ่มอะไหล่ใหม่';
  document.getElementById('partId').value = isEdit ? p.id : '';
  document.getElementById('partSku').value = isEdit ? p.sku : '';
  document.getElementById('partRack').value = isEdit ? p.rack_location : '';
  document.getElementById('partName').value = isEdit ? p.part_name : '';
  document.getElementById('partCarModel').value = isEdit ? p.car_model : '';
  document.getElementById('partCostPrice').value = isEdit ? p.cost_price : 0;
  document.getElementById('partSalePrice').value = isEdit ? p.sale_price : 0;
  document.getElementById('partStockQty').value = isEdit ? p.stock_qty : 0;
  document.getElementById('partStockGroup').classList.toggle('d-none', isEdit);
  document.getElementById('partAvgDemand').value = isEdit ? p.avg_daily_demand : 1;
  document.getElementById('partLeadTime').value = isEdit ? p.lead_time_days : 3;
  document.getElementById('partSafetyStock').value = isEdit ? p.safety_stock : 5;
  state.modals.part.show();
}

async function handlePartSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('partId').value;
  const payload = {
    sku: document.getElementById('partSku').value.trim(),
    rack_location: document.getElementById('partRack').value.trim(),
    part_name: document.getElementById('partName').value.trim(),
    car_model: document.getElementById('partCarModel').value.trim(),
    cost_price: Number(document.getElementById('partCostPrice').value),
    sale_price: Number(document.getElementById('partSalePrice').value),
    avg_daily_demand: Number(document.getElementById('partAvgDemand').value),
    lead_time_days: Number(document.getElementById('partLeadTime').value),
    safety_stock: Number(document.getElementById('partSafetyStock').value),
  };
  if (!id) payload.stock_qty = Number(document.getElementById('partStockQty').value);

  try {
    const res = await CamppApi.request(id ? `parts.php?id=${id}` : 'parts.php', {
      method: id ? 'PUT' : 'POST',
      body: JSON.stringify(payload),
    });
    state.modals.part.hide();
    toast(res.message, 'success');
    await loadCurrentView();
  } catch (err) {
    toast(err.message, 'danger');
  }
}

window.deletePart = async (id) => {
  if (!window.confirm('ยืนยันการลบอะไหล่นี้?')) return;
  try {
    const res = await CamppApi.request(`parts.php?id=${id}`, { method: 'DELETE' });
    toast(res.message, 'success');
    await loadCurrentView();
  } catch (err) {
    toast(err.message, 'danger');
  }
};

// ----------------------------------------------------------------------------
// Fast/Slow Moving, Transactions, Users
// ----------------------------------------------------------------------------
async function loadFastSlow() {
  const days = document.getElementById('reportDaysSelect').value || '30';
  const res = await CamppApi.request(`analytics.php?action=movement&days=${days}`);
  renderMovementChart('fastSlowFullChartCanvas', res, 'fastSlowChart');
  document.getElementById('fastSlowTableBody').innerHTML = res.data.map((i) => `
    <tr>
      <td><span class="status-pill ${i.movement_class === 'FAST' ? 'status-normal' : 'status-warning'}">${esc(i.movement_label)}</span></td>
      <td><div class="fw-bold font-monospace">${esc(i.sku)}</div><div>${esc(i.part_name)}</div></td>
      <td class="text-end fw-bold">${i.total_sold_qty}</td>
      <td class="text-end">${i.stock_qty} / ${i.rop}</td>
      <td class="text-end">${money(i.total_revenue)}</td>
      <td class="text-end fw-bold text-success">${money(i.total_profit)}</td>
      <td class="text-end">${i.turnover_rate}x</td>
    </tr>
  `).join('');
}

async function loadTransactions() {
  const type = document.getElementById('txTypeFilter').value;
  const res = await CamppApi.request(`transactions.php?limit=100${type ? `&type=${type}` : ''}`);
  document.getElementById('transactionsTableBody').innerHTML = res.data.map((t) => `
    <tr>
      <td style="white-space:nowrap;">${fmtDate(t.created_at)}</td>
      <td><span class="status-pill ${t.tx_type === 'SALE' ? 'status-urgent' : 'status-normal'}">${t.tx_type}</span></td>
      <td><span class="fw-bold font-monospace">${esc(t.sku)}</span><br>${esc(t.part_name)}</td>
      <td><span class="rack-badge">${esc(t.rack_location)}</span></td>
      <td class="text-end fw-bold">${t.qty_change > 0 ? `+${t.qty_change}` : t.qty_change}</td>
      <td class="text-end font-monospace">${t.stock_before} → <strong>${t.stock_after}</strong></td>
      <td>${esc(t.actor_name)}</td>
    </tr>
  `).join('');
}

async function loadUsers() {
  const res = await CamppApi.request('users.php');
  state.users = res.data;
  document.getElementById('usersTableBody').innerHTML = res.data.map((u) => `
    <tr>
      <td>#${u.id}</td>
      <td class="fw-bold font-monospace">${esc(u.username)}</td>
      <td>${esc(u.full_name)}</td>
      <td><span class="badge text-bg-secondary">${esc(u.role)}</span></td>
      <td>${fmtDate(u.created_at)}</td>
      <td class="text-center">
        <button class="btn btn-sm btn-outline-primary" onclick="window.editUser(${u.id})">แก้ไข</button>
        <button class="btn btn-sm btn-outline-danger" ${u.id === state.user.id ? 'disabled' : ''} onclick="window.deleteUser(${u.id})">ลบ</button>
      </td>
    </tr>
  `).join('');
}

window.editUser = (id) => {
  const u = state.users.find((x) => x.id === id);
  if (u) openUserModal(u);
};

function openUserModal(u) {
  const isEdit = Boolean(u);
  document.getElementById('userModalTitle').textContent = isEdit ? 'แก้ไขผู้ใช้งาน' : 'เพิ่มผู้ใช้งานใหม่';
  document.getElementById('editUserId').value = isEdit ? u.id : '';
  document.getElementById('userUsername').value = isEdit ? u.username : '';
  document.getElementById('userUsername').disabled = isEdit;
  document.getElementById('userFullNameInput').value = isEdit ? u.full_name : '';
  document.getElementById('userRoleSelect').value = isEdit ? u.role : 'sales';
  document.getElementById('userPasswordInput').value = '';
  document.getElementById('userPasswordInput').required = !isEdit;
  document.getElementById('userPassLabel').textContent = isEdit ? 'รหัสผ่านใหม่ (เว้นว่างได้)' : 'Password *';
  state.modals.user.show();
}

async function handleUserSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('editUserId').value;
  const payload = {
    full_name: document.getElementById('userFullNameInput').value.trim(),
    role: document.getElementById('userRoleSelect').value,
  };
  const pass = document.getElementById('userPasswordInput').value;
  if (pass) payload.password = pass;
  if (!id) payload.username = document.getElementById('userUsername').value.trim();

  try {
    const res = await CamppApi.request(id ? `users.php?id=${id}` : 'users.php', {
      method: id ? 'PATCH' : 'POST',
      body: JSON.stringify(payload),
    });
    state.modals.user.hide();
    toast(res.message, 'success');
    await loadUsers();
  } catch (err) {
    toast(err.message, 'danger');
  }
}

window.deleteUser = async (id) => {
  if (!window.confirm('ยืนยันการลบผู้ใช้งาน?')) return;
  try {
    const res = await CamppApi.request(`users.php?id=${id}`, { method: 'DELETE' });
    toast(res.message, 'success');
    await loadUsers();
  } catch (err) {
    toast(err.message, 'danger');
  }
};

document.addEventListener('DOMContentLoaded', initApp);
