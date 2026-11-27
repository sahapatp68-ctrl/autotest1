// ============================================================================
// Smart AutoParts Inventory & ROP Alert System - Argon Dashboard Controller
// ============================================================================

const state = {
  user: null,
  activeView: 'dashboard',
  parts: [],
  dashboardData: null,
  fastSlowData: null,
  transactions: [],
  users: [],
  cart: [], // [{ part, qty }]
  alertOnlyFilter: false,
  dashboardChart: null,
  fastSlowFullChart: null,
};

const ROLE_META = {
  admin: { label: 'Admin (เจ้าของร้าน)', badgeClass: 'badge-primary' },
  inventory: { label: 'Inventory (เจ้าหน้าที่คลัง)', badgeClass: 'badge-warning' },
  sales: { label: 'Sales (พนักงานขาย)', badgeClass: 'badge-success' },
};

const VIEW_HEADERS = {
  dashboard: {
    title: 'Dashboard ภาพรวมคลังสินค้า & แจ้งเตือน ROP',
    subtitle: 'ติดตามระดับสต็อก แจ้งเตือนจุดสั่งซื้อซ้ำ (stock_qty <= rop) และแนวโน้มการหมุนเวียนอะไหล่',
  },
  pos: {
    title: 'ค้นหาอะไหล่และตัดสต็อกขายหน้าร้าน (POS)',
    subtitle: 'ค้นหาตำแหน่งชั้นวางและตัดสต็อกแบบ Real-time ผ่าน Database Transaction',
  },
  inventory: {
    title: 'คลังอะไหล่ยานยนต์ & รับของเข้าสต็อก',
    subtitle: 'จัดการรับเข้าสต็อก อัปเดต Lead Time จริง และคำนวณ Reorder Point อัตโนมัติ',
  },
  fastslow: {
    title: 'รายงานวิเคราะห์สินค้าหมุนเร็ว / หมุนช้า',
    subtitle: 'วิเคราะห์ยอดขาย กำไรขั้นต้น และความเร็วในการหมุนเวียนอะไหล่ (เฉพาะ Admin)',
  },
  transactions: {
    title: 'ประวัติความเคลื่อนไหวสต็อก',
    subtitle: 'ตรวจสอบรายการขาย (SALE) และการรับเข้า (RESTOCK) พร้อมยอดคงเหลือก่อน-หลัง',
  },
  users: {
    title: 'จัดการผู้ใช้งานและสิทธิ์ RBAC',
    subtitle: 'สร้างบัญชี กำหนดบทบาท และเข้ารหัสรหัสผ่านด้วย Argon2id',
  },
};

// ----------------------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------------------
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatMoney(num) {
  return `฿${Number(num || 0).toLocaleString('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatInt(num) {
  return Number(num || 0).toLocaleString('th-TH');
}

function formatDateTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  return d.toLocaleString('th-TH', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function calcROP(avgDailyDemand, leadTime, safetyStock) {
  const d = Math.max(0, Number(avgDailyDemand) || 0);
  const l = Math.max(0, Number(leadTime) || 0);
  const s = Math.max(0, Number(safetyStock) || 0);
  return Math.ceil((d * l) + s);
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  const iconMap = {
    success: 'fa-circle-check text-success',
    danger: 'fa-circle-exclamation text-danger',
    warning: 'fa-triangle-exclamation text-warning',
    info: 'fa-circle-info text-primary',
  };
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `
    <i class="fa-solid ${iconMap[type] || iconMap.info}" style="margin-top:2px;"></i>
    <div>${escapeHtml(message)}</div>
  `;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.25s ease';
    setTimeout(() => toast.remove(), 260);
  }, 4200);
}

function openModal(id) {
  document.getElementById(id).classList.remove('hidden');
}

function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}

// ----------------------------------------------------------------------------
// Init & Role-Based UI Setup
// ----------------------------------------------------------------------------
async function initApp() {
  const token = ApiClient.getToken();
  if (!token) {
    window.location.href = 'login.html';
    return;
  }

  try {
    const meRes = await ApiClient.request('/auth/me');
    state.user = meRes.user;
    ApiClient.saveSession(token, meRes.user);
  } catch {
    ApiClient.clearSession();
    window.location.href = 'login.html';
    return;
  }

  applyRoleUI();
  bindEvents();

  // Default landing view by role: Sales starts at POS, Admin/Inventory starts at Dashboard
  const defaultView = state.user.role === 'sales' ? 'pos' : 'dashboard';
  await switchView(defaultView);
}

function applyRoleUI() {
  const { role, full_name, username } = state.user;
  const meta = ROLE_META[role] || { label: role, badgeClass: 'badge-dark' };

  document.getElementById('userAvatar').textContent = (full_name || username || 'U').charAt(0).toUpperCase();
  document.getElementById('userFullName').textContent = full_name || username;
  document.getElementById('userRoleBadge').innerHTML = `<span class="badge ${meta.badgeClass}">${escapeHtml(meta.label)}</span>`;

  // Filter sidebar nav items by role
  document.querySelectorAll('.nav-item').forEach((btn) => {
    const allowed = (btn.dataset.roles || '').split(',');
    btn.classList.toggle('hidden', !allowed.includes(role));
  });

  // Strictly hide cost_price columns for non-admin (especially sales!)
  const isAdmin = role === 'admin';
  document.getElementById('posCostTh').classList.toggle('hidden', !isAdmin);
  document.getElementById('invCostTh').classList.toggle('hidden', !isAdmin);
  document.getElementById('addPartBtn').classList.toggle('hidden', !isAdmin);

  if (role === 'sales') {
    document.getElementById('posRoleHint').textContent =
      'สิทธิ์พนักงานขาย (Sales): แสดงเฉพาะราคาขายและตำแหน่งชั้นวาง (ซ่อนราคาทุนอัตโนมัติ)';
    document.getElementById('ropActionTh').classList.add('hidden');
    // Sales only sees SALE filter in transaction log
    document.getElementById('txTypeFilter').value = 'SALE';
    document.getElementById('txTypeFilter').disabled = true;
  } else {
    document.getElementById('ropActionTh').classList.remove('hidden');
  }

  // Admin gets period selector on Dashboard Fast/Slow chart
  document.getElementById('chartDaysSelect').classList.toggle('hidden', !isAdmin);
}

function bindEvents() {
  // Sidebar navigation
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchView(btn.dataset.view);
      document.getElementById('sidebar').classList.remove('open');
    });
  });

  // Mobile sidebar toggle
  document.getElementById('mobileMenuBtn').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('open');
  });

  // Logout
  document.getElementById('logoutBtn').addEventListener('click', () => {
    ApiClient.clearSession();
    window.location.href = 'login.html';
  });

  // Refresh button
  document.getElementById('refreshAllBtn').addEventListener('click', async () => {
    await loadCurrentView();
    showToast('อัปเดตข้อมูลล่าสุดเรียบร้อยแล้ว', 'success');
  });

  // Close modal buttons & backdrop click
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });
  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.classList.add('hidden');
    });
  });

  // Dashboard chart period selector (Admin)
  document.getElementById('chartDaysSelect').addEventListener('change', () => loadDashboardView());
  document.getElementById('reportDaysSelect').addEventListener('change', () => loadFastSlowView());

  // POS Search
  let posTimer = null;
  document.getElementById('posSearchInput').addEventListener('input', (e) => {
    clearTimeout(posTimer);
    posTimer = setTimeout(() => loadParts(e.target.value, false, 'pos'), 200);
  });
  document.getElementById('posClearSearchBtn').addEventListener('click', () => {
    document.getElementById('posSearchInput').value = '';
    loadParts('', false, 'pos');
  });
  document.getElementById('clearCartBtn').addEventListener('click', () => {
    state.cart = [];
    renderCart();
  });
  document.getElementById('checkoutBtn').addEventListener('click', () => handleCheckout(false));
  document.getElementById('checkoutPrintBtn').addEventListener('click', () => handleCheckout(true));
  document.getElementById('reprintReceiptBtn').addEventListener('click', () => {
    if (state.lastSaleReceipt) printSaleReceipt(state.lastSaleReceipt);
  });

  // Inventory Search & ROP Filter
  let invTimer = null;
  document.getElementById('invSearchInput').addEventListener('input', (e) => {
    clearTimeout(invTimer);
    invTimer = setTimeout(() => loadParts(e.target.value, state.alertOnlyFilter, 'inventory'), 200);
  });
  document.getElementById('filterAlertOnlyBtn').addEventListener('click', (e) => {
    state.alertOnlyFilter = !state.alertOnlyFilter;
    e.currentTarget.classList.toggle('btn-danger', state.alertOnlyFilter);
    e.currentTarget.classList.toggle('btn-outline', !state.alertOnlyFilter);
    loadParts(document.getElementById('invSearchInput').value, state.alertOnlyFilter, 'inventory');
  });

  // Add Part button (Admin)
  document.getElementById('addPartBtn').addEventListener('click', () => openPartModal(null));

  // Transactions filter
  document.getElementById('txTypeFilter').addEventListener('change', () => loadTransactionsView());

  // Add User button (Admin)
  document.getElementById('addUserBtn').addEventListener('click', () => openUserModal(null));

  // Forms
  document.getElementById('restockForm').addEventListener('submit', handleRestockSubmit);
  document.getElementById('leadTimeForm').addEventListener('submit', handleLeadTimeSubmit);
  document.getElementById('partForm').addEventListener('submit', handlePartSubmit);
  document.getElementById('userForm').addEventListener('submit', handleUserSubmit);

  // Live ROP preview in Part modal
  ['partAvgDemand', 'partLeadTime', 'partSafetyStock'].forEach((id) => {
    document.getElementById(id).addEventListener('input', updatePartRopPreview);
  });

  // Live ROP preview in Lead Time modal
  document.getElementById('ltDaysInput').addEventListener('input', updateLeadTimeRopPreview);
}

// ----------------------------------------------------------------------------
// View Router
// ----------------------------------------------------------------------------
async function switchView(viewName) {
  state.activeView = viewName;

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });
  document.querySelectorAll('.view-section').forEach((sec) => {
    sec.classList.toggle('hidden', sec.id !== `view-${viewName}`);
  });

  const header = VIEW_HEADERS[viewName] || VIEW_HEADERS.dashboard;
  document.getElementById('pageTitle').textContent = header.title;
  document.getElementById('pageSubtitle').textContent = header.subtitle;

  await loadCurrentView();
}

async function loadCurrentView() {
  try {
    if (state.activeView === 'dashboard') {
      await loadDashboardView();
    } else if (state.activeView === 'pos') {
      await loadParts(document.getElementById('posSearchInput').value, false, 'pos');
      renderCart();
      // Keep sidebar ROP badge fresh
      refreshRopBadge();
    } else if (state.activeView === 'inventory') {
      await loadParts(document.getElementById('invSearchInput').value, state.alertOnlyFilter, 'inventory');
    } else if (state.activeView === 'fastslow') {
      await loadFastSlowView();
    } else if (state.activeView === 'transactions') {
      await loadTransactionsView();
    } else if (state.activeView === 'users') {
      await loadUsersView();
    }
  } catch (err) {
    showToast(err.message, 'danger');
  }
}

async function refreshRopBadge() {
  try {
    const dash = await ApiClient.request('/reports/dashboard');
    updateRopBadge(dash.kpis.rop_alert_count);
  } catch {
    // ignore background badge refresh errors
  }
}

function updateRopBadge(count) {
  const badge = document.getElementById('navRopBadge');
  badge.textContent = count;
  badge.classList.toggle('hidden', !count || count <= 0);
}

// ----------------------------------------------------------------------------
// VIEW 1: DASHBOARD (KPIs + ROP Alert Table + Fast/Slow Moving Chart)
// ----------------------------------------------------------------------------
async function loadDashboardView() {
  const isAdmin = state.user.role === 'admin';
  const days = document.getElementById('chartDaysSelect').value || '30';

  const requests = [ApiClient.request('/reports/dashboard')];
  if (isAdmin) {
    requests.push(ApiClient.request(`/analytics/movement?days=${days}`));
  } else {
    requests.push(ApiClient.request('/parts'));
  }

  const [dashRes, secondaryRes] = await Promise.all(requests);
  state.dashboardData = dashRes;

  updateRopBadge(dashRes.kpis.rop_alert_count);
  renderKpiCards(dashRes.kpis);
  renderRopAlertTable(dashRes.rop_alerts);

  if (isAdmin) {
    state.fastSlowData = secondaryRes;
    document.getElementById('dashboardChartTitle').innerHTML =
      '<i class="fa-solid fa-chart-column text-primary"></i> เปรียบเทียบสินค้าหมุนเร็ว / หมุนช้า';
    document.getElementById('dashboardChartSub').textContent =
      `ยอดขายย้อนหลัง ${secondaryRes.period_days} วัน (Fast vs Slow Moving)`;
    renderFastSlowChart('dashboardChartCanvas', secondaryRes, 'dashboardChart');
    document.getElementById('chartLegendNote').innerHTML = `
      <span class="badge badge-success">หมุนเร็ว: ${secondaryRes.summary.fast_count} รายการ (${secondaryRes.summary.fast_units_sold} ชิ้น)</span>
      <span class="badge badge-warning">ปานกลาง: ${secondaryRes.summary.medium_count} รายการ</span>
      <span class="badge badge-info">หมุนช้า: ${secondaryRes.summary.slow_count} รายการ (${secondaryRes.summary.slow_units_sold} ชิ้น)</span>
    `;
  } else {
    // Inventory & Sales see Stock vs ROP Level bar chart (no restricted Fast/Slow profit data)
    document.getElementById('dashboardChartTitle').innerHTML =
      '<i class="fa-solid fa-layer-group text-primary"></i> เปรียบเทียบสต็อกคงเหลือ vs จุดสั่งซื้อซ้ำ (ROP)';
    document.getElementById('dashboardChartSub').textContent =
      'แสดง 8 รายการที่ใกล้หรือต่ำกว่าจุดสั่งซื้อซ้ำมากที่สุด';
    renderStockVsRopChart('dashboardChartCanvas', secondaryRes.data.slice(0, 8));
    document.getElementById('chartLegendNote').textContent =
      'แท่งสีแดงคือรายการที่สต็อกคงเหลือ <= จุด ROP ซึ่งต้องเร่งสั่งซื้อซ้ำเข้าคลัง';
  }
}

function renderKpiCards(kpis) {
  const isAdmin = state.user.role === 'admin';
  const alertHighlight = kpis.rop_alert_count > 0 ? 'kpi-danger-highlight' : '';

  const fourthCard = isAdmin
    ? `
      <div class="kpi-card">
        <div>
          <div class="kpi-label">มูลค่าสต็อกราคาทุน (Admin)</div>
          <div class="kpi-value">${formatMoney(kpis.total_cost_value)}</div>
          <div class="kpi-sub">กำไรคาดการณ์: <strong class="text-success">${formatMoney(kpis.estimated_stock_margin)}</strong></div>
        </div>
        <div class="kpi-icon bg-gradient-info"><i class="fa-solid fa-coins"></i></div>
      </div>
    `
    : `
      <div class="kpi-card">
        <div>
          <div class="kpi-label">มูลค่าสต็อกราคาขาย</div>
          <div class="kpi-value">${formatMoney(kpis.total_retail_value)}</div>
          <div class="kpi-sub">ยอดขาย 30 วัน: <strong>${formatInt(kpis.units_sold_30d)} ชิ้น</strong></div>
        </div>
        <div class="kpi-icon bg-gradient-info"><i class="fa-solid fa-tags"></i></div>
      </div>
    `;

  document.getElementById('kpiGrid').innerHTML = `
    <div class="kpi-card">
      <div>
        <div class="kpi-label">รายการอะไหล่ทั้งหมด</div>
        <div class="kpi-value">${formatInt(kpis.total_skus)} SKU</div>
        <div class="kpi-sub">สต็อกรวม <strong>${formatInt(kpis.total_stock_units)} ชิ้น</strong></div>
      </div>
      <div class="kpi-icon bg-gradient-primary"><i class="fa-solid fa-boxes-stacked"></i></div>
    </div>

    <div class="kpi-card ${alertHighlight}">
      <div>
        <div class="kpi-label">แจ้งเตือนจุดสั่งซื้อซ้ำ (ROP)</div>
        <div class="kpi-value ${kpis.rop_alert_count > 0 ? 'text-danger' : 'text-success'}">${formatInt(kpis.rop_alert_count)} รายการ</div>
        <div class="kpi-sub">สินค้าหมดสต็อก: <strong class="text-danger">${formatInt(kpis.out_of_stock_count)} รายการ</strong></div>
      </div>
      <div class="kpi-icon bg-gradient-danger"><i class="fa-solid fa-bell"></i></div>
    </div>

    <div class="kpi-card">
      <div>
        <div class="kpi-label">ยอดขายวันนี้</div>
        <div class="kpi-value">${formatMoney(kpis.today_revenue)}</div>
        <div class="kpi-sub">ขายออก <strong>${formatInt(kpis.today_units_sold)} ชิ้น</strong> (${kpis.today_sale_tx_count} รายการ)</div>
      </div>
      <div class="kpi-icon bg-gradient-success"><i class="fa-solid fa-cash-register"></i></div>
    </div>

    ${fourthCard}
  `;
}

function renderRopAlertTable(alerts) {
  const canRestock = state.user.role === 'admin' || state.user.role === 'inventory';
  const badge = document.getElementById('ropAlertSummaryBadge');
  badge.textContent = `${alerts.length} รายการ`;
  badge.className = alerts.length > 0 ? 'badge badge-danger' : 'badge badge-success';

  const tbody = document.getElementById('ropAlertTableBody');
  if (!alerts.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="${canRestock ? 6 : 5}">
          <div class="empty-state">
            <i class="fa-solid fa-circle-check text-success"></i>
            <div>สต็อกทุกรายการอยู่ในเกณฑ์ปลอดภัย (สูงกว่าจุด ROP ทั้งหมด)</div>
          </div>
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = alerts
    .map((p) => {
      const rowClass = p.stock_qty === 0 ? 'row-out-of-stock' : 'row-rop-alert';
      const actionTd = canRestock
        ? `<td class="text-center">
            <button class="btn btn-danger btn-sm" onclick="window.openRestockById(${p.id})">
              <i class="fa-solid fa-plus"></i> รับเข้า
            </button>
          </td>`
        : '';

      return `
        <tr class="${rowClass}">
          <td>
            <div class="fw-bold mono text-danger">${escapeHtml(p.sku)}</div>
            <div class="fw-bold">${escapeHtml(p.part_name)}</div>
            <div class="text-muted" style="font-size:0.75rem;">${escapeHtml(p.car_model)}</div>
          </td>
          <td><span class="rack-pill">${escapeHtml(p.rack_location)}</span></td>
          <td class="text-right">
            <span class="badge badge-danger">${p.stock_qty} / ROP ${p.rop}</span>
            <div class="text-danger" style="font-size:0.73rem; margin-top:2px;">
              ${p.stock_qty === 0 ? 'หมดสต็อก!' : `ต่ำกว่า ROP ${p.rop_deficit} ชิ้น`}
            </div>
          </td>
          <td class="text-right">${p.lead_time_days} วัน<br><span class="text-muted" style="font-size:0.73rem;">SS: ${p.safety_stock}</span></td>
          <td class="text-right fw-bold text-primary">+${p.recommended_order_qty} ชิ้น</td>
          ${actionTd}
        </tr>
      `;
    })
    .join('');

  // Store alerts in state.parts fallback so quick restock works even before opening Inventory view
  alerts.forEach((a) => {
    const idx = state.parts.findIndex((x) => x.id === a.id);
    if (idx >= 0) state.parts[idx] = a;
    else state.parts.push(a);
  });
}

function renderFastSlowChart(canvasId, report, chartKey) {
  const ctx = document.getElementById(canvasId).getContext('2d');
  if (state[chartKey]) {
    state[chartKey].destroy();
  }

  const items = report.data;
  const labels = items.map((i) => i.sku);
  const values = items.map((i) => i.total_sold_qty);
  const bgColors = items.map((i) => {
    if (i.movement_class === 'FAST') return 'rgba(45, 206, 137, 0.85)';
    if (i.movement_class === 'MEDIUM') return 'rgba(251, 99, 64, 0.85)';
    return 'rgba(17, 205, 239, 0.85)';
  });

  state[chartKey] = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: `ยอดขาย (${report.period_days} วัน) - ชิ้น`,
          data: values,
          backgroundColor: bgColors,
          borderRadius: 6,
          maxBarThickness: 34,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: (ctxItems) => {
              const item = items[ctxItems[0].dataIndex];
              return `${item.sku} - ${item.part_name}`;
            },
            label: (ctxItem) => {
              const item = items[ctxItem.dataIndex];
              return [
                `กลุ่ม: ${item.movement_label}`,
                `ยอดขาย: ${item.total_sold_qty} ชิ้น (${formatMoney(item.total_revenue)})`,
                `คงเหลือ: ${item.stock_qty} ชิ้น (ROP: ${item.rop})`,
              ];
            },
          },
        },
      },
      scales: {
        y: {
          beginAtZero: true,
          grid: { color: '#edf2f7' },
          title: { display: true, text: 'จำนวนที่ขายได้ (ชิ้น)' },
        },
        x: {
          grid: { display: false },
        },
      },
    },
  });
}

function renderStockVsRopChart(canvasId, parts) {
  const ctx = document.getElementById(canvasId).getContext('2d');
  if (state.dashboardChart) {
    state.dashboardChart.destroy();
  }

  state.dashboardChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: parts.map((p) => p.sku),
      datasets: [
        {
          label: 'สต็อกคงเหลือ',
          data: parts.map((p) => p.stock_qty),
          backgroundColor: parts.map((p) => (p.is_rop_alert ? 'rgba(245, 54, 92, 0.85)' : 'rgba(94, 114, 228, 0.85)')),
          borderRadius: 5,
        },
        {
          label: 'จุดสั่งซื้อซ้ำ (ROP)',
          data: parts.map((p) => p.rop),
          backgroundColor: 'rgba(251, 99, 64, 0.35)',
          borderColor: '#fb6340',
          borderWidth: 1.5,
          borderRadius: 5,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        y: { beginAtZero: true, grid: { color: '#edf2f7' } },
        x: { grid: { display: false } },
      },
    },
  });
}

// ----------------------------------------------------------------------------
// PARTS LOADER (Shared by POS & Inventory Views)
// ----------------------------------------------------------------------------
async function loadParts(search = '', alertOnly = false, targetView = 'inventory') {
  const qs = new URLSearchParams();
  if (search.trim()) qs.set('search', search.trim());
  if (alertOnly) qs.set('alertOnly', 'true');

  const res = await ApiClient.request(`/parts?${qs.toString()}`);
  state.parts = res.data;

  if (!search.trim() && !alertOnly) {
    updateRopBadge(res.alert_count);
  }

  if (targetView === 'pos') {
    renderPosPartsTable(res.data);
  } else {
    renderInventoryTable(res.data);
  }
}

// ----------------------------------------------------------------------------
// VIEW 2: POS (Search + Cart + Atomic Checkout)
// ----------------------------------------------------------------------------
function renderPosPartsTable(parts) {
  const isAdmin = state.user.role === 'admin';
  const tbody = document.getElementById('posPartsTableBody');

  if (!parts.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="${isAdmin ? 6 : 5}">
          <div class="empty-state">
            <i class="fa-solid fa-box-open"></i>
            <div>ไม่พบรายการอะไหล่ที่ตรงกับคำค้นหา</div>
          </div>
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = parts
    .map((p) => {
      const outOfStock = p.stock_qty <= 0;
      const rowClass = outOfStock ? 'row-out-of-stock' : p.is_rop_alert ? 'row-rop-alert' : '';
      const costTd = isAdmin ? `<td class="text-right text-muted">${formatMoney(p.cost_price)}</td>` : '';
      const stockBadge = outOfStock
        ? '<span class="badge badge-danger">หมดสต็อก (0)</span>'
        : p.is_rop_alert
          ? `<span class="badge badge-danger">${p.stock_qty} ชิ้น (≤ ROP)</span>`
          : `<span class="badge badge-success">${p.stock_qty} ชิ้น</span>`;

      return `
        <tr class="${rowClass}">
          <td>
            <div class="fw-bold mono text-primary">${escapeHtml(p.sku)}</div>
            <div class="fw-bold">${escapeHtml(p.part_name)}</div>
            <div class="text-muted" style="font-size:0.75rem;">${escapeHtml(p.car_model)}</div>
          </td>
          <td><span class="rack-pill"><i class="fa-solid fa-location-dot"></i> ${escapeHtml(p.rack_location)}</span></td>
          ${costTd}
          <td class="text-right fw-bold">${formatMoney(p.sale_price)}</td>
          <td class="text-right">${stockBadge}</td>
          <td class="text-center">
            <button
              class="btn btn-primary btn-sm"
              ${outOfStock ? 'disabled' : ''}
              onclick="window.addToCart(${p.id})"
            >
              <i class="fa-solid fa-cart-plus"></i> ใส่ตะกร้า
            </button>
          </td>
        </tr>
      `;
    })
    .join('');
}

window.addToCart = function addToCart(partId) {
  const part = state.parts.find((p) => p.id === partId);
  if (!part || part.stock_qty <= 0) return;

  const existing = state.cart.find((c) => c.part.id === partId);
  if (existing) {
    if (existing.qty >= part.stock_qty) {
      showToast(`ไม่สามารถเพิ่มเกินสต็อกคงเหลือ (${part.stock_qty} ชิ้น)`, 'warning');
      return;
    }
    existing.qty += 1;
  } else {
    state.cart.push({ part, qty: 1 });
  }
  renderCart();
};

window.updateCartQty = function updateCartQty(partId, deltaOrValue, isAbsolute = false) {
  const idx = state.cart.findIndex((c) => c.part.id === partId);
  if (idx < 0) return;

  const item = state.cart[idx];
  const nextQty = isAbsolute ? Math.trunc(Number(deltaOrValue) || 0) : item.qty + deltaOrValue;

  if (nextQty <= 0) {
    state.cart.splice(idx, 1);
  } else if (nextQty > item.part.stock_qty) {
    showToast(`สต็อกคงเหลือสำหรับ ${item.part.sku} มีเพียง ${item.part.stock_qty} ชิ้น`, 'warning');
    item.qty = item.part.stock_qty;
  } else {
    item.qty = nextQty;
  }
  renderCart();
};

function renderCart() {
  const listEl = document.getElementById('posCartList');
  const checkoutBtn = document.getElementById('checkoutBtn');
  const checkoutPrintBtn = document.getElementById('checkoutPrintBtn');

  if (!state.cart.length) {
    listEl.innerHTML = `
      <div class="empty-state" style="padding:1.6rem 0.5rem;">
        <i class="fa-solid fa-basket-shopping"></i>
        <div>ยังไม่มีรายการสินค้าในตะกร้า</div>
      </div>
    `;
    document.getElementById('cartTotalQty').textContent = '0 ชิ้น';
    document.getElementById('cartGrandTotal').textContent = formatMoney(0);
    checkoutBtn.disabled = true;
    checkoutPrintBtn.disabled = true;
    return;
  }

  let totalQty = 0;
  let grandTotal = 0;

  listEl.innerHTML = state.cart
    .map(({ part, qty }) => {
      const lineTotal = Number(part.sale_price) * qty;
      totalQty += qty;
      grandTotal += lineTotal;
      return `
        <div class="cart-item">
          <div class="cart-item-info">
            <div class="cart-item-name">${escapeHtml(part.part_name)}</div>
            <div class="cart-item-sub">
              <span class="mono">${escapeHtml(part.sku)}</span> · ชั้นวาง <strong>${escapeHtml(part.rack_location)}</strong> · ${formatMoney(part.sale_price)}
            </div>
          </div>
          <div class="qty-control">
            <button type="button" onclick="window.updateCartQty(${part.id}, -1)">-</button>
            <input type="number" min="1" max="${part.stock_qty}" value="${qty}" onchange="window.updateCartQty(${part.id}, this.value, true)" />
            <button type="button" onclick="window.updateCartQty(${part.id}, 1)">+</button>
          </div>
          <div class="text-right" style="min-width:74px;">
            <div class="fw-bold">${formatMoney(lineTotal)}</div>
          </div>
        </div>
      `;
    })
    .join('');

  document.getElementById('cartTotalQty').textContent = `${formatInt(totalQty)} ชิ้น`;
  document.getElementById('cartGrandTotal').textContent = formatMoney(grandTotal);
  checkoutBtn.disabled = false;
  checkoutPrintBtn.disabled = false;
}

function printSaleReceipt(saleRes) {
  const summary = saleRes.summary || {};
  const items = Array.isArray(saleRes.items) ? saleRes.items : [];
  const receiptNo = items[0]?.transaction_id ? `RCP-${String(items[0].transaction_id).padStart(6, '0')}` : `RCP-${Date.now()}`;
  const printedAt = formatDateTime(summary.timestamp || new Date().toISOString());

  const rowsHtml = items
    .map(
      (item, idx) => `
      <tr>
        <td style="text-align:center;">${idx + 1}</td>
        <td>
          <div style="font-weight:600;">${escapeHtml(item.part?.part_name || '')}</div>
          <div style="font-size:11px; color:#555;">${escapeHtml(item.part?.sku || '')} · ชั้นวาง ${escapeHtml(item.part?.rack_location || '-')}</div>
        </td>
        <td style="text-align:right;">${formatInt(item.qty_sold)}</td>
        <td style="text-align:right;">${formatMoney(item.unit_sale_price)}</td>
        <td style="text-align:right; font-weight:600;">${formatMoney(item.line_total)}</td>
      </tr>
    `
    )
    .join('');

  const receiptHtml = `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <title>ใบเสร็จรับเงิน ${escapeHtml(receiptNo)}</title>
  <style>
    body { font-family: 'Prompt', 'Tahoma', sans-serif; color: #111; margin: 24px; font-size: 13px; }
    .receipt { max-width: 680px; margin: 0 auto; border: 1px solid #ddd; border-radius: 8px; padding: 24px; }
    .header { text-align: center; border-bottom: 2px solid #1B365D; padding-bottom: 12px; margin-bottom: 16px; }
    .header h1 { margin: 0; font-size: 20px; color: #1B365D; }
    .header p { margin: 4px 0 0; font-size: 12px; color: #555; }
    .meta { display: flex; justify-content: space-between; margin-bottom: 14px; font-size: 12px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th, td { border-bottom: 1px solid #e5e7eb; padding: 8px 6px; vertical-align: top; }
    th { background: #f8fafc; text-align: left; font-size: 12px; }
    .totals { margin-top: 16px; text-align: right; }
    .totals .grand { font-size: 18px; font-weight: 700; color: #1B365D; margin-top: 4px; }
    .footer { text-align: center; margin-top: 22px; font-size: 11px; color: #666; }
    @media print { body { margin: 0; } .receipt { border: none; } }
  </style>
</head>
<body>
  <div class="receipt">
    <div class="header">
      <h1>Smart AutoParts ROP</h1>
      <p>ใบเสร็จรับเงิน / ใบตัดสต็อกขายหน้าร้าน (Receipt)</p>
    </div>
    <div class="meta">
      <div><strong>เลขที่ใบเสร็จ:</strong> ${escapeHtml(receiptNo)}<br><strong>ผู้ทำรายการ:</strong> ${escapeHtml(summary.sold_by || '-')}</div>
      <div style="text-align:right;"><strong>วันที่-เวลา:</strong> ${escapeHtml(printedAt)}<br><strong>จำนวนรวม:</strong> ${formatInt(summary.total_items)} ชิ้น</div>
    </div>
    <table>
      <thead>
        <tr>
          <th style="width:36px; text-align:center;">#</th>
          <th>รายการอะไหล่</th>
          <th style="text-align:right; width:64px;">จำนวน</th>
          <th style="text-align:right; width:100px;">ราคา/หน่วย</th>
          <th style="text-align:right; width:110px;">รวมเงิน</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div class="totals">
      <div>จำนวนรายการทั้งหมด: ${formatInt(summary.total_items)} ชิ้น</div>
      <div class="grand">ยอดชำระสุทธิ: ${formatMoney(summary.grand_total)}</div>
    </div>
    <div class="footer">ขอบคุณที่ใช้บริการ Smart AutoParts ROP</div>
  </div>
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`;

  const printWin = window.open('', '_blank', 'width=760,height=720');
  if (!printWin) {
    showToast('เบราว์เซอร์บล็อกหน้าต่างพิมพ์ กรุณาอนุญาต Pop-up แล้วกด "พิมพ์ใบเสร็จล่าสุดอีกครั้ง"', 'warning');
    return;
  }
  printWin.document.open();
  printWin.document.write(receiptHtml);
  printWin.document.close();
}

async function handleCheckout(shouldPrint = false) {
  if (!state.cart.length) return;
  const btn = document.getElementById('checkoutBtn');
  const printBtn = document.getElementById('checkoutPrintBtn');
  btn.disabled = true;
  printBtn.disabled = true;
  if (shouldPrint) {
    printBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> กำลังตัดสต็อกและเตรียมใบเสร็จ...';
  } else {
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> กำลังตัดสต็อก (DB Transaction)...';
  }

  try {
    const payload = {
      items: state.cart.map((c) => ({ part_id: c.part.id, qty: c.qty })),
    };

    const res = await ApiClient.request('/transactions/sale', {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    state.lastSaleReceipt = res;
    state.cart = [];
    renderCart();

    showToast(`ตัดสต็อกขายสำเร็จ ยอดรวม ${formatMoney(res.summary.grand_total)}`, 'success');

    if (res.summary.rop_alerts_triggered > 0) {
      showToast(
        `แจ้งเตือน ROP! มีอะไหล่ ${res.summary.rop_alerts_triggered} รายการที่ลดลงถึงจุดสั่งซื้อซ้ำแล้ว`,
        'warning'
      );
    }

    const receiptBox = document.getElementById('lastReceiptBox');
    document.getElementById('lastReceiptText').innerHTML = `
      ขายออก ${res.summary.total_items} ชิ้น · ยอดสุทธิ <strong>${formatMoney(res.summary.grand_total)}</strong> · ผู้ขาย: ${escapeHtml(res.summary.sold_by)}
    `;
    receiptBox.classList.remove('hidden');

    if (shouldPrint) {
      printSaleReceipt(res);
    }

    await loadParts(document.getElementById('posSearchInput').value, false, 'pos');
    refreshRopBadge();
  } catch (err) {
    showToast(err.message, 'danger');
  } finally {
    const empty = state.cart.length === 0;
    btn.disabled = empty;
    printBtn.disabled = empty;
    btn.innerHTML = '<i class="fa-solid fa-check-circle"></i> ยืนยันการขายและตัดสต็อกทันที';
    printBtn.innerHTML = '<i class="fa-solid fa-print"></i> พิมพ์ใบเสร็จและตัดสต็อก';
  }
}

// ----------------------------------------------------------------------------
// VIEW 3: INVENTORY MANAGEMENT (RESTOCK, LEAD TIME, ADMIN CRUD)
// ----------------------------------------------------------------------------
function renderInventoryTable(parts) {
  const isAdmin = state.user.role === 'admin';
  const tbody = document.getElementById('inventoryTableBody');

  if (!parts.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="${isAdmin ? 9 : 8}">
          <div class="empty-state">
            <i class="fa-solid fa-boxes-stacked"></i>
            <div>ไม่พบรายการอะไหล่</div>
          </div>
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = parts
    .map((p) => {
      const rowClass = p.stock_qty === 0 ? 'row-out-of-stock' : p.is_rop_alert ? 'row-rop-alert' : '';
      const costTd = isAdmin ? `<td class="text-right">${formatMoney(p.cost_price)}</td>` : '';
      const statusBadge = p.stock_qty === 0
        ? '<span class="badge badge-danger"><i class="fa-solid fa-circle-xmark"></i> หมดสต็อก</span>'
        : p.is_rop_alert
          ? '<span class="badge badge-danger"><i class="fa-solid fa-triangle-exclamation"></i> ต่ำกว่า ROP</span>'
          : '<span class="badge badge-success"><i class="fa-solid fa-circle-check"></i> ปกติ</span>';

      const adminButtons = isAdmin
        ? `
          <button class="btn btn-outline btn-sm" title="แก้ไขสินค้าและพารามิเตอร์ ROP" onclick="window.openPartById(${p.id})">
            <i class="fa-solid fa-pen"></i>
          </button>
          <button class="btn btn-outline btn-sm text-danger" title="ลบรายการ" onclick="window.deletePartById(${p.id})">
            <i class="fa-solid fa-trash"></i>
          </button>
        `
        : '';

      return `
        <tr class="${rowClass}">
          <td>
            <div class="fw-bold mono text-primary">${escapeHtml(p.sku)}</div>
            <div class="fw-bold">${escapeHtml(p.part_name)}</div>
            <div class="text-muted" style="font-size:0.75rem;">${escapeHtml(p.car_model)}</div>
          </td>
          <td><span class="rack-pill">${escapeHtml(p.rack_location)}</span></td>
          ${costTd}
          <td class="text-right fw-bold">${formatMoney(p.sale_price)}</td>
          <td class="text-right">
            <strong class="${p.is_rop_alert ? 'text-danger' : ''}">${p.stock_qty}</strong>
            <span class="text-muted"> / ${p.rop}</span>
          </td>
          <td class="text-right">${Number(p.avg_daily_demand).toFixed(2)}</td>
          <td class="text-right">${p.lead_time_days} วัน / SS ${p.safety_stock}</td>
          <td>${statusBadge}</td>
          <td class="text-center" style="white-space:nowrap;">
            <button class="btn btn-success btn-sm" title="รับของเข้าสต็อก" onclick="window.openRestockById(${p.id})">
              <i class="fa-solid fa-plus"></i> รับเข้า
            </button>
            <button class="btn btn-warning btn-sm" title="อัปเดต Lead Time จริง" onclick="window.openLeadTimeById(${p.id})">
              <i class="fa-solid fa-clock"></i> LT
            </button>
            ${adminButtons}
          </td>
        </tr>
      `;
    })
    .join('');
}

// Restock Modal
window.openRestockById = function openRestockById(partId) {
  const p = state.parts.find((x) => x.id === partId);
  if (!p) return;

  document.getElementById('restockPartId').value = p.id;
  document.getElementById('restockQty').value = p.recommended_order_qty > 0 ? p.recommended_order_qty : 10;
  document.getElementById('restockLeadTime').value = p.lead_time_days;
  document.getElementById('restockPartSummary').innerHTML = `
    <div>
      <strong>${escapeHtml(p.sku)} - ${escapeHtml(p.part_name)}</strong><br>
      คงเหลือปัจจุบัน: <strong>${p.stock_qty} ชิ้น</strong> | ROP: <strong>${p.rop} ชิ้น</strong> | ชั้นวาง: <strong>${escapeHtml(p.rack_location)}</strong>
    </div>
  `;
  openModal('restockModal');
};

async function handleRestockSubmit(e) {
  e.preventDefault();
  const part_id = Number(document.getElementById('restockPartId').value);
  const qty = Number(document.getElementById('restockQty').value);
  const ltRaw = document.getElementById('restockLeadTime').value;

  try {
    const res = await ApiClient.request('/transactions/restock', {
      method: 'POST',
      body: JSON.stringify({
        part_id,
        qty,
        actual_lead_time_days: ltRaw === '' ? undefined : Number(ltRaw),
      }),
    });
    closeModal('restockModal');
    showToast(res.message, 'success');
    await loadCurrentView();
  } catch (err) {
    showToast(err.message, 'danger');
  }
}

// Lead Time Modal (Inventory & Admin)
window.openLeadTimeById = function openLeadTimeById(partId) {
  const p = state.parts.find((x) => x.id === partId);
  if (!p) return;

  document.getElementById('ltPartId').value = p.id;
  document.getElementById('ltAvgDemand').value = p.avg_daily_demand;
  document.getElementById('ltSafetyStock').value = p.safety_stock;
  document.getElementById('ltDaysInput').value = p.lead_time_days;
  document.getElementById('ltRackInput').value = p.rack_location;
  document.getElementById('ltPartSummary').innerHTML = `
    <div>
      <strong>${escapeHtml(p.sku)} - ${escapeHtml(p.part_name)}</strong><br>
      ยอดขายเฉลี่ย/วัน: <strong>${p.avg_daily_demand}</strong> | Safety Stock: <strong>${p.safety_stock}</strong>
    </div>
  `;
  updateLeadTimeRopPreview();
  openModal('leadTimeModal');
};

function updateLeadTimeRopPreview() {
  const demand = Number(document.getElementById('ltAvgDemand').value) || 0;
  const lt = Number(document.getElementById('ltDaysInput').value) || 0;
  const ss = Number(document.getElementById('ltSafetyStock').value) || 0;
  const rop = calcROP(demand, lt, ss);
  document.getElementById('ltFormulaPreview').textContent = `ROP = Math.ceil((${demand} * ${lt}) + ${ss})`;
  document.getElementById('ltRopResult').textContent = `${rop} ชิ้น`;
}

async function handleLeadTimeSubmit(e) {
  e.preventDefault();
  const partId = Number(document.getElementById('ltPartId').value);
  const lead_time_days = Number(document.getElementById('ltDaysInput').value);
  const rack_location = document.getElementById('ltRackInput').value.trim();

  try {
    const res = await ApiClient.request(`/parts/${partId}/lead-time`, {
      method: 'PATCH',
      body: JSON.stringify({ lead_time_days, rack_location }),
    });
    closeModal('leadTimeModal');
    showToast(res.message, 'success');
    await loadCurrentView();
  } catch (err) {
    showToast(err.message, 'danger');
  }
}

// Add / Edit Part Modal (Admin)
window.openPartById = function openPartById(partId) {
  const p = state.parts.find((x) => x.id === partId);
  if (p) openPartModal(p);
};

function openPartModal(part) {
  const isEdit = Boolean(part);
  document.getElementById('partModalTitle').innerHTML = isEdit
    ? '<i class="fa-solid fa-pen-to-square text-primary"></i> แก้ไขข้อมูลอะไหล่ &amp; พารามิเตอร์ ROP'
    : '<i class="fa-solid fa-plus-circle text-primary"></i> เพิ่มอะไหล่ใหม่เข้าคลัง';

  document.getElementById('partId').value = isEdit ? part.id : '';
  document.getElementById('partSku').value = isEdit ? part.sku : '';
  document.getElementById('partRack').value = isEdit ? part.rack_location : '';
  document.getElementById('partName').value = isEdit ? part.part_name : '';
  document.getElementById('partCarModel').value = isEdit ? part.car_model : '';
  document.getElementById('partCostPrice').value = isEdit ? part.cost_price : 0;
  document.getElementById('partSalePrice').value = isEdit ? part.sale_price : 0;
  document.getElementById('partStockQty').value = isEdit ? part.stock_qty : 0;
  document.getElementById('partStockGroup').classList.toggle('hidden', isEdit);
  document.getElementById('partAvgDemand').value = isEdit ? part.avg_daily_demand : 1;
  document.getElementById('partLeadTime').value = isEdit ? part.lead_time_days : 3;
  document.getElementById('partSafetyStock').value = isEdit ? part.safety_stock : 5;

  updatePartRopPreview();
  openModal('partModal');
}

function updatePartRopPreview() {
  const demand = Number(document.getElementById('partAvgDemand').value) || 0;
  const lt = Number(document.getElementById('partLeadTime').value) || 0;
  const ss = Number(document.getElementById('partSafetyStock').value) || 0;
  const rop = calcROP(demand, lt, ss);
  document.getElementById('partFormulaPreview').textContent = `ROP = Math.ceil((${demand} * ${lt}) + ${ss})`;
  document.getElementById('partRopResult').textContent = `${rop} ชิ้น`;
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

  if (!id) {
    payload.stock_qty = Number(document.getElementById('partStockQty').value);
  }

  try {
    const res = await ApiClient.request(id ? `/parts/${id}` : '/parts', {
      method: id ? 'PUT' : 'POST',
      body: JSON.stringify(payload),
    });
    closeModal('partModal');
    showToast(res.message, 'success');
    await loadCurrentView();
  } catch (err) {
    showToast(err.message, 'danger');
  }
}

window.deletePartById = async function deletePartById(partId) {
  const p = state.parts.find((x) => x.id === partId);
  if (!p) return;
  if (!window.confirm(`ยืนยันการลบอะไหล่ ${p.sku} (${p.part_name})?`)) return;

  try {
    const res = await ApiClient.request(`/parts/${partId}`, { method: 'DELETE' });
    showToast(res.message, 'success');
    await loadCurrentView();
  } catch (err) {
    showToast(err.message, 'danger');
  }
};

// ----------------------------------------------------------------------------
// VIEW 4: FAST / SLOW MOVING REPORT (ADMIN ONLY)
// ----------------------------------------------------------------------------
async function loadFastSlowView() {
  const days = document.getElementById('reportDaysSelect').value || '30';
  const res = await ApiClient.request(`/analytics/movement?days=${days}`);
  state.fastSlowData = res;

  document.getElementById('fastSlowSummaryPills').innerHTML = `
    <span class="badge badge-success" style="font-size:0.82rem; padding:0.4rem 0.85rem;">
      <i class="fa-solid fa-bolt"></i> หมุนเร็ว (Fast): ${res.summary.fast_count} SKU (${formatInt(res.summary.fast_units_sold)} ชิ้น)
    </span>
    <span class="badge badge-warning" style="font-size:0.82rem; padding:0.4rem 0.85rem;">
      <i class="fa-solid fa-gauge"></i> ปานกลาง (Medium): ${res.summary.medium_count} SKU (${formatInt(res.summary.medium_units_sold)} ชิ้น)
    </span>
    <span class="badge badge-info" style="font-size:0.82rem; padding:0.4rem 0.85rem;">
      <i class="fa-solid fa-hourglass-half"></i> หมุนช้า (Slow): ${res.summary.slow_count} SKU (${formatInt(res.summary.slow_units_sold)} ชิ้น)
    </span>
  `;

  renderFastSlowChart('fastSlowFullChartCanvas', res, 'fastSlowFullChart');

  const tbody = document.getElementById('fastSlowTableBody');
  tbody.innerHTML = res.data
    .map((item) => {
      const clsBadge = item.movement_class === 'FAST'
        ? '<span class="badge badge-success">หมุนเร็ว (Fast)</span>'
        : item.movement_class === 'MEDIUM'
          ? '<span class="badge badge-warning">ปานกลาง (Medium)</span>'
          : '<span class="badge badge-info">หมุนช้า (Slow)</span>';

      return `
        <tr class="${item.is_rop_alert ? 'row-rop-alert' : ''}">
          <td>${clsBadge}</td>
          <td>
            <div class="fw-bold mono text-primary">${escapeHtml(item.sku)}</div>
            <div class="fw-bold">${escapeHtml(item.part_name)}</div>
          </td>
          <td class="text-right fw-bold">${formatInt(item.total_sold_qty)}</td>
          <td class="text-right">${item.actual_daily_avg.toFixed(2)}</td>
          <td class="text-right">${item.stock_qty} / ${item.rop}</td>
          <td class="text-right">${formatMoney(item.total_revenue)}</td>
          <td class="text-right fw-bold text-success">${formatMoney(item.total_profit)}</td>
          <td class="text-right">${item.turnover_rate}x</td>
        </tr>
      `;
    })
    .join('');
}

// ----------------------------------------------------------------------------
// VIEW 5: STOCK TRANSACTIONS LOG
// ----------------------------------------------------------------------------
async function loadTransactionsView() {
  const type = document.getElementById('txTypeFilter').value;
  const qs = type ? `?type=${type}&limit=100` : '?limit=100';
  const res = await ApiClient.request(`/transactions${qs}`);
  state.transactions = res.data;

  const tbody = document.getElementById('transactionsTableBody');
  if (!res.data.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7"><div class="empty-state"><i class="fa-solid fa-receipt"></i><div>ยังไม่มีประวัติเคลื่อนไหวสต็อก</div></div></td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = res.data
    .map((t) => {
      const isSale = t.tx_type === 'SALE';
      const typeBadge = isSale
        ? '<span class="badge badge-danger"><i class="fa-solid fa-arrow-down"></i> SALE</span>'
        : '<span class="badge badge-success"><i class="fa-solid fa-arrow-up"></i> RESTOCK</span>';
      const qtyDisplay = isSale
        ? `<span class="fw-bold text-danger">${t.qty_change}</span>`
        : `<span class="fw-bold text-success">+${t.qty_change}</span>`;

      return `
        <tr>
          <td style="white-space:nowrap;">${formatDateTime(t.created_at)}</td>
          <td>${typeBadge}</td>
          <td>
            <span class="mono fw-bold">${escapeHtml(t.sku)}</span><br>
            <span>${escapeHtml(t.part_name)}</span>
          </td>
          <td><span class="rack-pill">${escapeHtml(t.rack_location)}</span></td>
          <td class="text-right">${qtyDisplay} ชิ้น</td>
          <td class="text-right mono">${t.stock_before} → <strong>${t.stock_after}</strong></td>
          <td>
            <div class="fw-bold">${escapeHtml(t.actor_name)}</div>
            <span class="text-muted" style="font-size:0.74rem;">@${escapeHtml(t.username)} (${escapeHtml(t.actor_role)})</span>
          </td>
        </tr>
      `;
    })
    .join('');
}

// ----------------------------------------------------------------------------
// VIEW 6: USER MANAGEMENT (ADMIN ONLY)
// ----------------------------------------------------------------------------
async function loadUsersView() {
  const res = await ApiClient.request('/users');
  state.users = res.data;

  const tbody = document.getElementById('usersTableBody');
  tbody.innerHTML = res.data
    .map((u) => {
      const meta = ROLE_META[u.role] || { label: u.role, badgeClass: 'badge-dark' };
      const isSelf = u.id === state.user.id;
      return `
        <tr>
          <td class="mono">#${u.id}</td>
          <td class="fw-bold mono">${escapeHtml(u.username)} ${isSelf ? '<span class="badge badge-info">คุณ</span>' : ''}</td>
          <td>${escapeHtml(u.full_name)}</td>
          <td><span class="badge ${meta.badgeClass}">${escapeHtml(meta.label)}</span></td>
          <td>${formatDateTime(u.created_at)}</td>
          <td class="text-center">
            <button class="btn btn-outline btn-sm" onclick="window.openEditUserById(${u.id})">
              <i class="fa-solid fa-pen"></i> แก้ไข
            </button>
            <button class="btn btn-outline btn-sm text-danger" ${isSelf ? 'disabled' : ''} onclick="window.deleteUserById(${u.id})">
              <i class="fa-solid fa-trash"></i>
            </button>
          </td>
        </tr>
      `;
    })
    .join('');
}

window.openEditUserById = function openEditUserById(userId) {
  const u = state.users.find((x) => x.id === userId);
  if (u) openUserModal(u);
};

function openUserModal(user) {
  const isEdit = Boolean(user);
  document.getElementById('userModalTitle').innerHTML = isEdit
    ? '<i class="fa-solid fa-user-pen text-primary"></i> แก้ไขข้อมูลผู้ใช้งาน'
    : '<i class="fa-solid fa-user-plus text-primary"></i> เพิ่มผู้ใช้งานใหม่';

  document.getElementById('editUserId').value = isEdit ? user.id : '';
  document.getElementById('userUsername').value = isEdit ? user.username : '';
  document.getElementById('userUsername').disabled = isEdit;
  document.getElementById('userFullNameInput').value = isEdit ? user.full_name : '';
  document.getElementById('userRoleSelect').value = isEdit ? user.role : 'sales';
  document.getElementById('userPasswordInput').value = '';
  document.getElementById('userPasswordInput').required = !isEdit;
  document.getElementById('userPasswordLabel').textContent = isEdit
    ? 'ตั้งรหัสผ่านใหม่ (เว้นว่างหากไม่เปลี่ยน)'
    : 'รหัสผ่าน (อย่างน้อย 6 ตัว) *';

  openModal('userModal');
}

async function handleUserSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('editUserId').value;
  const payload = {
    full_name: document.getElementById('userFullNameInput').value.trim(),
    role: document.getElementById('userRoleSelect').value,
  };

  const password = document.getElementById('userPasswordInput').value;
  if (password) payload.password = password;
  if (!id) payload.username = document.getElementById('userUsername').value.trim();

  try {
    const res = await ApiClient.request(id ? `/users/${id}` : '/users', {
      method: id ? 'PATCH' : 'POST',
      body: JSON.stringify(payload),
    });
    closeModal('userModal');
    showToast(res.message, 'success');
    await loadUsersView();
  } catch (err) {
    showToast(err.message, 'danger');
  }
}

window.deleteUserById = async function deleteUserById(userId) {
  const u = state.users.find((x) => x.id === userId);
  if (!u) return;
  if (!window.confirm(`ยืนยันการลบผู้ใช้งาน @${u.username}?`)) return;

  try {
    const res = await ApiClient.request(`/users/${userId}`, { method: 'DELETE' });
    showToast(res.message, 'success');
    await loadUsersView();
  } catch (err) {
    showToast(err.message, 'danger');
  }
};

document.addEventListener('DOMContentLoaded', initApp);
