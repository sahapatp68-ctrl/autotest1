// ============================================================================
// Argon Dashboard Navy Edition - Interactive Standalone Controller
// Works immediately in VS Code Live Server with realistic Thai auto parts data
// ============================================================================

const DEMO_PARTS = [
  {
    id: 1,
    sku: 'OIL-TOY-001',
    part_name: 'ไส้กรองน้ำมันเครื่อง Toyota แท้',
    car_model: 'Toyota Vios / Yaris / Altis',
    rack_location: 'A1-01',
    cost_price: 120,
    sale_price: 220,
    stock_qty: 12,
    avg_daily_demand: 4.5,
    lead_time_days: 4,
    safety_stock: 10,
    sold_30d: 96,
  },
  {
    id: 2,
    sku: 'BRK-HON-002',
    part_name: 'ผ้าเบรกหน้า Honda เซรามิก',
    car_model: 'Honda Civic FC / FE / City',
    rack_location: 'A1-04',
    cost_price: 850,
    sale_price: 1450,
    stock_qty: 6,
    avg_daily_demand: 1.8,
    lead_time_days: 5,
    safety_stock: 5,
    sold_30d: 48,
  },
  {
    id: 3,
    sku: 'DSL-ISU-003',
    part_name: 'กรองโซล่า Isuzu Blue Power',
    car_model: 'Isuzu D-Max 1.9 / 3.0 / MU-X',
    rack_location: 'A2-03',
    cost_price: 260,
    sale_price: 460,
    stock_qty: 18,
    avg_daily_demand: 3.8,
    lead_time_days: 4,
    safety_stock: 8,
    sold_30d: 84,
  },
  {
    id: 4,
    sku: 'SPK-NGK-004',
    part_name: 'หัวเทียนอิริเดียม NGK (ชุด 4 หัว)',
    car_model: 'Honda Jazz / Mazda 2 / Toyota Vios',
    rack_location: 'B1-01',
    cost_price: 680,
    sale_price: 1120,
    stock_qty: 25,
    avg_daily_demand: 3.5,
    lead_time_days: 4,
    safety_stock: 7,
    sold_30d: 78,
  },
  {
    id: 5,
    sku: 'BLT-TOY-005',
    part_name: 'สายพานหน้าเครื่อง Toyota Revo',
    car_model: 'Toyota Hilux Revo / Fortuner 2.4',
    rack_location: 'B1-05',
    cost_price: 390,
    sale_price: 690,
    stock_qty: 5,
    avg_daily_demand: 1.3,
    lead_time_days: 5,
    safety_stock: 4,
    sold_30d: 32,
  },
  {
    id: 6,
    sku: 'WIP-BSH-006',
    part_name: 'ใบปัดน้ำฝน Bosch AeroTwin 24"/14"',
    car_model: 'Universal / Toyota / Honda / Isuzu',
    rack_location: 'A3-01',
    cost_price: 240,
    sale_price: 450,
    stock_qty: 20,
    avg_daily_demand: 3.2,
    lead_time_days: 3,
    safety_stock: 7,
    sold_30d: 68,
  },
  {
    id: 7,
    sku: 'BAT-GS-007',
    part_name: 'แบตเตอรี่แห้ง GS MF 65Ah (12V)',
    car_model: 'Isuzu D-Max / Toyota Revo / Vigo',
    rack_location: 'E1-01',
    cost_price: 1850,
    sale_price: 2650,
    stock_qty: 11,
    avg_daily_demand: 1.5,
    lead_time_days: 4,
    safety_stock: 4,
    sold_30d: 38,
  },
  {
    id: 8,
    sku: 'AIR-TOY-008',
    part_name: 'กรองอากาศเครื่องยนต์ Toyota Altis',
    car_model: 'Toyota Corolla Altis 2014-2023',
    rack_location: 'A2-01',
    cost_price: 170,
    sale_price: 320,
    stock_qty: 44,
    avg_daily_demand: 2.5,
    lead_time_days: 4,
    safety_stock: 8,
    sold_30d: 58,
  },
  {
    id: 9,
    sku: 'SHK-KYB-009',
    part_name: 'โช้คอัพหน้า KYB New SR Special',
    car_model: 'Toyota Corolla Altis / Camry',
    rack_location: 'C1-03',
    cost_price: 1950,
    sale_price: 3150,
    stock_qty: 16,
    avg_daily_demand: 0.3,
    lead_time_days: 7,
    safety_stock: 3,
    sold_30d: 6,
  },
  {
    id: 10,
    sku: 'ALT-DEN-010',
    part_name: 'ไดชาร์จ Denso 12V 90A แท้',
    car_model: 'Mitsubishi Triton / Pajero Sport',
    rack_location: 'C2-01',
    cost_price: 3600,
    sale_price: 5400,
    stock_qty: 10,
    avg_daily_demand: 0.15,
    lead_time_days: 10,
    safety_stock: 2,
    sold_30d: 3,
  },
  {
    id: 11,
    sku: 'RAD-NSN-011',
    part_name: 'หม้อน้ำอลูมิเนียม Nissan Almera',
    car_model: 'Nissan Almera / March 1.2',
    rack_location: 'D1-02',
    cost_price: 1650,
    sale_price: 2750,
    stock_qty: 12,
    avg_daily_demand: 0.2,
    lead_time_days: 7,
    safety_stock: 2,
    sold_30d: 4,
  },
  {
    id: 12,
    sku: 'CMP-DEN-012',
    part_name: 'คลัตช์คอมแอร์ Denso แท้',
    car_model: 'Honda CR-V / Accord G9',
    rack_location: 'C2-04',
    cost_price: 1450,
    sale_price: 2350,
    stock_qty: 9,
    avg_daily_demand: 0.12,
    lead_time_days: 8,
    safety_stock: 2,
    sold_30d: 2,
  },
];

const appState = {
  role: 'admin', // 'admin' | 'inventory' | 'sales'
  user: null,
  dataSource: 'demo', // 'mysql' | 'demo'
  dashboardKpis: null,
  activeSection: 'overview',
  ropFilter: 'ALL', // 'ALL' | 'URGENT' | 'NEAR' | 'NORMAL'
  posSearch: '',
  cart: [], // [{ partId, qty }]
  parts: DEMO_PARTS.map((p) => ({ ...p })),
  overviewChart: null,
  reportChart: null,
};

const SECTION_META = {
  overview: {
    title: 'ภาพรวมคลังสินค้า & แจ้งเตือนจุดสั่งซื้อซ้ำ (ROP)',
    subtitle: 'ติดตามความแม่นยำสต็อก (IRA) รายการสั่งซื้อด่วน และเปรียบเทียบ Fast-Moving vs Slow-Moving Parts',
  },
  pos: {
    title: 'ตัดสต็อกขายหน้าร้าน (POS Real-time)',
    subtitle: 'ค้นหาอะไหล่และตำแหน่งชั้นวาง ตัดสต็อกทันทีพร้อมตรวจสอบเงื่อนไขแจ้งเตือน ROP อัตโนมัติ',
  },
  rop: {
    title: 'ศูนย์แจ้งเตือนจุดสั่งซื้อซ้ำ (ROP Alert Center)',
    subtitle: 'คำนวณอัตโนมัติจากสูตร ROP = Math.ceil((avgDailyDemand * leadTime) + safetyStock)',
  },
  fastslow: {
    title: 'รายงานสินค้าหมุนเร็ว / หมุนช้า (Fast & Slow Moving)',
    subtitle: 'วิเคราะห์ยอดขายย้อนหลัง 30 วัน อัตราการหมุนเวียน และช่วยลดสินค้าค้างสต็อก',
  },
  rbac: {
    title: 'สิทธิ์ผู้ใช้งานและการควบคุมการเข้าถึง (RBAC)',
    subtitle: 'เปรียบเทียบสิทธิ์ Admin (เจ้าของร้าน) vs Sales Staff (พนักงานขาย) และการซ่อนราคาทุน',
  },
};

// ----------------------------------------------------------------------------
// Core Formulas & Status Logic
// ----------------------------------------------------------------------------
function calculateROP(part) {
  return Math.ceil((part.avg_daily_demand * part.lead_time_days) + part.safety_stock);
}

function getRopStatus(part) {
  const rop = calculateROP(part);
  const nearThreshold = Math.ceil(rop * 1.25);

  if (part.stock_qty <= rop) {
    return {
      code: 'URGENT',
      label: 'สั่งซื้อด่วน',
      badgeClass: 'status-urgent',
      rowClass: 'row-urgent',
      icon: 'fa-triangle-exclamation',
      rop,
      recommendedQty: Math.max(10, Math.ceil(rop + part.avg_daily_demand * 7 - part.stock_qty)),
    };
  }
  if (part.stock_qty <= nearThreshold) {
    return {
      code: 'NEAR',
      label: 'ใกล้ถึงจุด ROP',
      badgeClass: 'status-warning',
      rowClass: 'row-warning',
      icon: 'fa-clock',
      rop,
      recommendedQty: Math.max(5, Math.ceil(rop * 1.5 - part.stock_qty)),
    };
  }
  return {
    code: 'NORMAL',
    label: 'ปกติ',
    badgeClass: 'status-normal',
    rowClass: '',
    icon: 'fa-circle-check',
    rop,
    recommendedQty: 0,
  };
}

function isFastMoving(part) {
  return part.sold_30d >= 25;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatBaht(num) {
  return `฿${Number(num || 0).toLocaleString('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function showToast(message, type = 'info') {
  const stack = document.getElementById('toastStack');
  const iconMap = {
    success: 'fa-circle-check text-success',
    danger: 'fa-triangle-exclamation text-danger',
    warning: 'fa-bell text-warning',
    info: 'fa-circle-info text-primary',
  };
  const el = document.createElement('div');
  el.className = `argon-toast toast-${type}`;
  el.innerHTML = `<i class="fa-solid ${iconMap[type] || iconMap.info} mt-1"></i><div>${message}</div>`;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s ease';
    setTimeout(() => el.remove(), 260);
  }, 4000);
}

// ----------------------------------------------------------------------------
// Role Switching (Admin vs Sales Staff)
// ----------------------------------------------------------------------------
function setRole(newRole) {
  if (appState.dataSource === 'mysql' && appState.user && appState.user.role !== 'admin' && newRole === 'admin') {
    showToast(
      `สิทธิ์จริงจาก MySQL JWT คือ <strong>${escapeHtml(appState.user.role)}</strong> ไม่สามารถสลับเป็น Admin เพื่อดูราคาทุนได้ กรุณาเข้าสู่ระบบด้วยบัญชี Admin ที่ <a href="login.html" class="fw-bold">login.html</a>`,
      'warning'
    );
    return;
  }

  appState.role = newRole;
  renderAll();
  const label = newRole === 'admin'
    ? 'สลับเป็นสิทธิ์ Admin (เจ้าของร้าน) — แสดงราคาทุนและกำไรขั้นต้นครบถ้วน'
    : 'สลับเป็นสิทธิ์ Sales Staff (พนักงานขาย) — ซ่อนราคาทุน (cost_price) อัตโนมัติแล้ว';
  showToast(label, newRole === 'admin' ? 'info' : 'success');
}

function renderRoleIndicators() {
  const isAdmin = appState.role === 'admin';
  const isInventory = appState.role === 'inventory';

  // Topbar role button
  document.getElementById('currentRoleText').textContent = isAdmin
    ? 'Admin (เจ้าของร้าน)'
    : isInventory
      ? 'Inventory (เจ้าหน้าที่คลัง)'
      : 'Sales Staff (พนักงานขาย)';

  // Sidebar footer user badge
  document.getElementById('sidebarUserName').textContent = appState.user?.full_name
    || (isAdmin ? 'สมชาย กิจเจริญ' : isInventory ? 'วิชัย คลังแน่น' : 'พิมพ์ชนก ขายดี');
  document.getElementById('sidebarUserRole').innerHTML = isAdmin
    ? '<span class="badge rounded-pill text-bg-primary">Admin • เห็นราคาทุน</span>'
    : isInventory
      ? '<span class="badge rounded-pill text-bg-warning text-dark">Inventory • ซ่อนราคาทุน</span>'
      : '<span class="badge rounded-pill text-bg-success">Sales • ซ่อนราคาทุน</span>';

  // Role Notice Banner
  const noticeBar = document.getElementById('roleNoticeBar');
  noticeBar.className = `role-notice-bar ${isAdmin ? 'role-notice-admin' : 'role-notice-sales'}`;
  const sourceBadge = appState.dataSource === 'mysql'
    ? '<span class="badge rounded-pill text-bg-success ms-2"><i class="fa-solid fa-database me-1"></i>MySQL Live</span>'
    : '<a href="login.html" class="badge rounded-pill text-bg-warning text-dark text-decoration-none ms-2"><i class="fa-solid fa-right-to-bracket me-1"></i>โหมดตัวอย่าง • คลิกเข้าสู่ระบบเพื่อดึงข้อมูลจริงจาก MySQL</a>';
  document.getElementById('roleNoticeText').innerHTML = isAdmin
    ? `<i class="fa-solid fa-user-shield me-2"></i><strong>โหมดปัจจุบัน: Admin (เจ้าของร้าน)</strong> — มองเห็น <code>cost_price</code> (ราคาทุน), กำไรขั้นต้น และควบคุมจุด ROP ได้ทั้งหมด ${sourceBadge}`
    : isInventory
      ? `<i class="fa-solid fa-boxes-stacked me-2"></i><strong>โหมดปัจจุบัน: Inventory (เจ้าหน้าที่คลัง)</strong> — รับเข้าสต็อกและดูแจ้งเตือน ROP ได้ (ระบบ RBAC <strong>ซ่อนราคาทุน</strong> อัตโนมัติ) ${sourceBadge}`
      : `<i class="fa-solid fa-eye-slash me-2"></i><strong>โหมดปัจจุบัน: Sales Staff (พนักงานขาย)</strong> — ระบบ RBAC <strong>ซ่อนราคาทุน (cost_price)</strong> และข้อมูลกำไรอัตโนมัติในทุกตารางและหน้า POS ${sourceBadge}`;

  // Toggle cost columns across all tables
  document.querySelectorAll('.col-cost-only').forEach((el) => {
    el.classList.toggle('d-none', !isAdmin);
  });

  // Update Modal selection states
  document.getElementById('roleCardAdmin').classList.toggle('selected', isAdmin);
  document.getElementById('roleCardSales').classList.toggle('selected', !isAdmin);
  document.getElementById('rbacQuickAdminBtn').className = isAdmin
    ? 'btn btn-navy'
    : 'btn btn-outline-secondary';
  document.getElementById('rbacQuickSalesBtn').className = !isAdmin
    ? 'btn btn-success'
    : 'btn btn-outline-secondary';
}

// ----------------------------------------------------------------------------
// KPI Summary Cards (4 Cards)
// ----------------------------------------------------------------------------
function renderKPIs() {
  const totalSkus = appState.parts.length;
  const totalUnits = appState.parts.reduce((sum, p) => sum + p.stock_qty, 0);
  const statuses = appState.parts.map((p) => getRopStatus(p));
  const urgentCount = statuses.filter((s) => s.code === 'URGENT').length;
  const nearCount = statuses.filter((s) => s.code === 'NEAR').length;

  document.getElementById('kpiTotalSku').textContent = `${totalSkus} SKU`;
  document.getElementById('kpiTotalUnits').textContent = `คงเหลือรวม ${totalUnits.toLocaleString('th-TH')} ชิ้น`;

  document.getElementById('kpiRopAlertCount').textContent = `${urgentCount} รายการ`;
  document.getElementById('kpiRopBreakdown').textContent = `สั่งซื้อด่วน ${urgentCount} • ใกล้ถึงจุด ROP ${nearCount}`;

  // Update Cards 2 and 4 with real MySQL KPIs when connected
  if (appState.dataSource === 'mysql' && appState.dashboardKpis) {
    const k = appState.dashboardKpis;
    const isAdmin = appState.role === 'admin' && k.total_cost_value !== undefined;

    const secLabel = document.getElementById('kpiSecondaryLabel');
    const secVal = document.getElementById('kpiSecondaryValue');
    const secSub = document.getElementById('kpiSecondarySub');
    if (secLabel && secVal && secSub) {
      secLabel.textContent = 'ยอดขายย้อนหลัง 30 วัน (MySQL)';
      secVal.textContent = formatBaht(k.revenue_30d);
      secSub.innerHTML = `<span class="text-success fw-semibold">${Number(k.units_sold_30d || 0).toLocaleString('th-TH')} ชิ้น</span> <span class="text-muted">• วันนี้ ${Number(k.today_units_sold || 0).toLocaleString('th-TH')} ชิ้น</span>`;
    }

    const fLabel = document.getElementById('kpiFourthLabel');
    const fVal = document.getElementById('kpiFourthValue');
    const fSub = document.getElementById('kpiFourthSub');
    if (fLabel && fVal && fSub) {
      if (isAdmin) {
        fLabel.textContent = 'มูลค่าสต็อกราคาทุน (Admin)';
        fVal.textContent = formatBaht(k.total_cost_value);
        fSub.innerHTML = `<span class="text-success fw-semibold">กำไรคาดการณ์ ${formatBaht(k.estimated_stock_margin)}</span>`;
      } else {
        fLabel.textContent = 'มูลค่าสต็อกราคาขาย (MySQL)';
        fVal.textContent = formatBaht(k.total_retail_value);
        fSub.innerHTML = `<span class="text-muted">สินค้าหมดสต็อก ${Number(k.out_of_stock_count || 0)} รายการ</span>`;
      }
    }
  }

  // Update sidebar badge
  const navBadge = document.getElementById('sidebarRopBadge');
  navBadge.textContent = urgentCount;
  navBadge.classList.toggle('d-none', urgentCount === 0);
}

// ----------------------------------------------------------------------------
// ROP Alert Table (Overview + Dedicated ROP Tab)
// ----------------------------------------------------------------------------
function buildRopTableRows(partsList, showRestockBtn = true) {
  const isAdmin = appState.role === 'admin';
  const canRestock = appState.dataSource !== 'mysql'
    || (appState.user && (appState.user.role === 'admin' || appState.user.role === 'inventory'));

  if (!partsList.length) {
    return `
      <tr>
        <td colspan="${isAdmin ? 8 : 7}" class="text-center py-4 text-muted">
          <i class="fa-solid fa-circle-check text-success fs-4 d-block mb-1"></i>
          ไม่พบรายการอะไหล่ในสถานะที่เลือก
        </td>
      </tr>
    `;
  }

  return partsList
    .map((p) => {
      const st = getRopStatus(p);
      const costCell = isAdmin
        ? `<td class="text-end text-muted col-cost-only">${formatBaht(p.cost_price)}</td>`
        : '';
      const restockBtn = showRestockBtn
        ? canRestock
          ? `<button class="btn btn-sm ${st.code === 'URGENT' ? 'btn-danger' : 'btn-outline-primary'}" onclick="window.restockDemoPart(${p.id})">
               <i class="fa-solid fa-truck-ramp-box me-1"></i>รับเข้า +${st.recommendedQty || 15}
             </button>`
          : '<span class="text-muted small">เฉพาะคลัง/Admin</span>'
        : '';

      return `
        <tr class="${st.rowClass}">
          <td>
            <div class="fw-bold font-monospace" style="color:#1B365D;">${escapeHtml(p.sku)}</div>
            <div class="fw-semibold">${escapeHtml(p.part_name)}</div>
            <div class="text-muted" style="font-size:0.75rem;">${escapeHtml(p.car_model)}</div>
          </td>
          <td><span class="rack-badge"><i class="fa-solid fa-location-dot"></i>${escapeHtml(p.rack_location)}</span></td>
          ${costCell}
          <td class="text-end fw-semibold">${formatBaht(p.sale_price)}</td>
          <td class="text-end">
            <span class="fw-bold ${st.code === 'URGENT' ? 'text-danger' : ''}">${p.stock_qty}</span>
            <span class="text-muted"> / ${st.rop}</span>
            <div class="text-muted" style="font-size:0.72rem;">LT ${p.lead_time_days} วัน • SS ${p.safety_stock}</div>
          </td>
          <td>
            <span class="status-pill ${st.badgeClass}">
              <i class="fa-solid ${st.icon}"></i> ${st.label}
            </span>
          </td>
          <td class="text-end fw-bold" style="color:#1B365D;">
            ${st.recommendedQty > 0 ? `+${st.recommendedQty} ชิ้น` : '-'}
          </td>
          <td class="text-center">${restockBtn}</td>
        </tr>
      `;
    })
    .join('');
}

function getSortedPartsBySeverity() {
  const rank = { URGENT: 0, NEAR: 1, NORMAL: 2 };
  return [...appState.parts].sort((a, b) => {
    const sa = getRopStatus(a);
    const sb = getRopStatus(b);
    if (rank[sa.code] !== rank[sb.code]) return rank[sa.code] - rank[sb.code];
    return (a.stock_qty - sa.rop) - (b.stock_qty - sb.rop);
  });
}

function renderRopTables() {
  const sorted = getSortedPartsBySeverity();

  // Overview table: show top 8 items covering สั่งซื้อด่วน, ใกล้ถึงจุด ROP, and ปกติ
  document.getElementById('overviewRopTableBody').innerHTML = buildRopTableRows(sorted.slice(0, 8), true);

  // Full ROP Center table with status filter
  const filtered = sorted.filter((p) => {
    if (appState.ropFilter === 'ALL') return true;
    return getRopStatus(p).code === appState.ropFilter;
  });
  document.getElementById('fullRopTableBody').innerHTML = buildRopTableRows(filtered, true);
}

window.restockDemoPart = async function restockDemoPart(partId) {
  const part = appState.parts.find((p) => p.id === partId);
  if (!part) return;
  const st = getRopStatus(part);
  const addQty = st.recommendedQty || 15;

  if (appState.dataSource === 'mysql' && window.ApiClient) {
    try {
      const res = await ApiClient.request('/transactions/restock', {
        method: 'POST',
        body: JSON.stringify({ part_id: part.id, qty: addQty }),
      });
      await loadLiveDataFromMySQL();
      showToast(res.message || `รับเข้าสต็อก ${part.part_name} +${addQty} ชิ้นสำเร็จ`, 'success');
    } catch (err) {
      showToast(err.message || 'ไม่สามารถรับเข้าสต็อกได้', 'danger');
    }
    return;
  }

  part.stock_qty += addQty;
  renderAll();
  showToast(
    `รับเข้าสต็อก <strong>${part.part_name}</strong> จำนวน +${addQty} ชิ้น (คงเหลือใหม่: ${part.stock_qty} ชิ้น)`,
    'success'
  );
};

// ----------------------------------------------------------------------------
// Fast-Moving vs Slow-Moving Charts (Chart.js)
// ----------------------------------------------------------------------------
function renderMovementChart(canvasId, chartKey) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  if (appState[chartKey]) {
    appState[chartKey].destroy();
  }

  const isAdmin = appState.role === 'admin';
  const sortedBySales = [...appState.parts].sort((a, b) => b.sold_30d - a.sold_30d);
  const fastItems = sortedBySales.filter((p) => isFastMoving(p));
  const slowItems = sortedBySales.filter((p) => !isFastMoving(p));

  const labels = sortedBySales.map((p) => p.sku);
  const fastData = sortedBySales.map((p) => (isFastMoving(p) ? p.sold_30d : 0));
  const slowData = sortedBySales.map((p) => (!isFastMoving(p) ? p.sold_30d : 0));

  appState[chartKey] = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Fast-Moving (หมุนเร็ว ≥ 25 ชิ้น/เดือน)',
          data: fastData,
          backgroundColor: '#1B365D',
          borderRadius: 6,
          maxBarThickness: 28,
        },
        {
          label: 'Slow-Moving (หมุนช้า < 25 ชิ้น/เดือน)',
          data: slowData,
          backgroundColor: '#F59E0B',
          borderRadius: 6,
          maxBarThickness: 28,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'top',
          labels: { usePointStyle: true, boxWidth: 10, font: { family: 'Prompt', size: 12 } },
        },
        tooltip: {
          callbacks: {
            title: (items) => {
              const p = sortedBySales[items[0].dataIndex];
              return `${p.sku} — ${p.part_name}`;
            },
            label: (ctxItem) => {
              if (!ctxItem.raw) return null;
              const p = sortedBySales[ctxItem.dataIndex];
              const revenue = p.sold_30d * p.sale_price;
              const lines = [
                `ยอดขาย 30 วัน: ${p.sold_30d} ชิ้น (${formatBaht(revenue)})`,
                `คงเหลือ: ${p.stock_qty} ชิ้น | ROP: ${calculateROP(p)} ชิ้น`,
              ];
              if (isAdmin) {
                const profit = p.sold_30d * (p.sale_price - p.cost_price);
                lines.push(`กำไรขั้นต้น (Admin): ${formatBaht(profit)}`);
              }
              return lines;
            },
          },
        },
      },
      scales: {
        x: {
          stacked: true,
          grid: { display: false },
          ticks: { font: { family: 'Consolas', size: 11 } },
        },
        y: {
          stacked: true,
          beginAtZero: true,
          grid: { color: '#EEF2F7' },
          title: { display: true, text: 'ยอดขาย 30 วัน (ชิ้น)', font: { family: 'Prompt' } },
        },
      },
    },
  });

  // Update summary counters in overview & report tab
  const fastUnits = fastItems.reduce((s, p) => s + p.sold_30d, 0);
  const slowUnits = slowItems.reduce((s, p) => s + p.sold_30d, 0);
  const overviewNote = document.getElementById('chartMovementSummary');
  if (overviewNote) {
    overviewNote.innerHTML = `
      <span class="badge rounded-pill" style="background:#1B365D;">Fast-Moving: ${fastItems.length} SKU (${fastUnits} ชิ้น)</span>
      <span class="badge rounded-pill text-bg-warning text-dark">Slow-Moving: ${slowItems.length} SKU (${slowUnits} ชิ้น)</span>
    `;
  }
}

function renderFastSlowReportTable() {
  const isAdmin = appState.role === 'admin';
  const sorted = [...appState.parts].sort((a, b) => b.sold_30d - a.sold_30d);

  document.getElementById('fastSlowReportBody').innerHTML = sorted
    .map((p) => {
      const fast = isFastMoving(p);
      const revenue = p.sold_30d * p.sale_price;
      const profit = p.sold_30d * (p.sale_price - p.cost_price);
      const turnover = p.stock_qty > 0 ? (p.sold_30d / p.stock_qty).toFixed(2) : p.sold_30d;
      const profitTd = isAdmin
        ? `<td class="text-end fw-bold text-success col-cost-only">${formatBaht(profit)}</td>`
        : '';

      return `
        <tr>
          <td>
            ${fast
              ? '<span class="status-pill status-normal"><i class="fa-solid fa-bolt"></i> Fast-Moving</span>'
              : '<span class="status-pill status-warning"><i class="fa-solid fa-hourglass-half"></i> Slow-Moving</span>'}
          </td>
          <td>
            <div class="fw-bold font-monospace" style="color:#1B365D;">${escapeHtml(p.sku)}</div>
            <div class="fw-semibold">${escapeHtml(p.part_name)}</div>
          </td>
          <td class="text-end fw-bold">${p.sold_30d} ชิ้น</td>
          <td class="text-end">${p.stock_qty} / ${calculateROP(p)}</td>
          <td class="text-end">${formatBaht(revenue)}</td>
          ${profitTd}
          <td class="text-end fw-semibold">${turnover}x</td>
        </tr>
      `;
    })
    .join('');
}

// ----------------------------------------------------------------------------
// Interactive POS (ตัดสต็อกขายหน้าร้าน)
// ----------------------------------------------------------------------------
function renderPOS() {
  const isAdmin = appState.role === 'admin';
  const canSell = appState.dataSource !== 'mysql'
    || (appState.user && (appState.user.role === 'admin' || appState.user.role === 'sales'));
  const q = appState.posSearch.trim().toLowerCase();
  const filtered = appState.parts.filter((p) => {
    if (!q) return true;
    return (
      p.sku.toLowerCase().includes(q) ||
      p.part_name.toLowerCase().includes(q) ||
      p.car_model.toLowerCase().includes(q) ||
      p.rack_location.toLowerCase().includes(q)
    );
  });

  document.getElementById('posPartsBody').innerHTML = filtered
    .map((p) => {
      const st = getRopStatus(p);
      const costTd = isAdmin
        ? `<td class="text-end text-muted col-cost-only">${formatBaht(p.cost_price)}</td>`
        : '';
      return `
        <tr class="${st.rowClass}">
          <td>
            <div class="fw-bold font-monospace" style="color:#1B365D;">${escapeHtml(p.sku)}</div>
            <div class="fw-semibold">${escapeHtml(p.part_name)}</div>
            <div class="text-muted" style="font-size:0.74rem;">${escapeHtml(p.car_model)}</div>
          </td>
          <td><span class="rack-badge">${escapeHtml(p.rack_location)}</span></td>
          ${costTd}
          <td class="text-end fw-bold">${formatBaht(p.sale_price)}</td>
          <td class="text-end">
            <span class="status-pill ${st.badgeClass}">${p.stock_qty} ชิ้น</span>
          </td>
          <td class="text-center">
            <button class="btn btn-sm btn-navy" ${p.stock_qty <= 0 || !canSell ? 'disabled' : ''} onclick="window.addPosItem(${p.id})">
              <i class="fa-solid fa-cart-plus"></i> ขาย
            </button>
          </td>
        </tr>
      `;
    })
    .join('');

  renderCart();
}

window.addPosItem = function addPosItem(partId) {
  const part = appState.parts.find((p) => p.id === partId);
  if (!part || part.stock_qty <= 0) return;

  const existing = appState.cart.find((c) => c.partId === partId);
  if (existing) {
    if (existing.qty >= part.stock_qty) {
      showToast(`สต็อก ${escapeHtml(part.sku)} คงเหลือสูงสุด ${part.stock_qty} ชิ้น`, 'warning');
      return;
    }
    existing.qty += 1;
  } else {
    appState.cart.push({ partId, qty: 1 });
  }
  renderCart();
};

window.changeCartQty = function changeCartQty(partId, delta) {
  const idx = appState.cart.findIndex((c) => c.partId === partId);
  if (idx < 0) return;
  const part = appState.parts.find((p) => p.id === partId);
  const next = appState.cart[idx].qty + delta;
  if (next <= 0) appState.cart.splice(idx, 1);
  else if (part && next <= part.stock_qty) appState.cart[idx].qty = next;
  else showToast('ไม่สามารถขายเกินสต็อกคงเหลือได้', 'warning');
  renderCart();
};

function renderCart() {
  const container = document.getElementById('posCartItems');
  const checkoutBtn = document.getElementById('posCheckoutBtn');
  const canSell = appState.dataSource !== 'mysql'
    || (appState.user && (appState.user.role === 'admin' || appState.user.role === 'sales'));

  // Prune any stale cart entries whose part no longer exists after a live reload
  appState.cart = appState.cart.filter((item) => appState.parts.some((p) => p.id === item.partId));

  if (!appState.cart.length) {
    container.innerHTML = `
      <div class="text-center py-4 text-muted">
        <i class="fa-solid fa-basket-shopping fs-3 d-block mb-2 opacity-50"></i>
        ยังไม่มีรายการขายในตะกร้า
      </div>
    `;
    document.getElementById('posCartTotalQty').textContent = '0 ชิ้น';
    document.getElementById('posCartTotalPrice').textContent = formatBaht(0);
    checkoutBtn.disabled = true;
    return;
  }

  let totalQty = 0;
  let totalPrice = 0;

  container.innerHTML = appState.cart
    .map((item) => {
      const part = appState.parts.find((p) => p.id === item.partId);
      if (!part) return '';
      const lineTotal = part.sale_price * item.qty;
      totalQty += item.qty;
      totalPrice += lineTotal;
      return `
        <div class="d-flex align-items-center justify-content-between py-2 border-bottom">
          <div class="me-2" style="min-width:0;">
            <div class="fw-semibold text-truncate" style="font-size:0.84rem;">${escapeHtml(part.part_name)}</div>
            <div class="text-muted" style="font-size:0.74rem;">${escapeHtml(part.sku)} • ชั้นวาง ${escapeHtml(part.rack_location)} • ${formatBaht(part.sale_price)}</div>
          </div>
          <div class="d-flex align-items-center gap-2 flex-shrink-0">
            <div class="btn-group btn-group-sm">
              <button class="btn btn-outline-secondary" onclick="window.changeCartQty(${part.id}, -1)">-</button>
              <button class="btn btn-light fw-bold" disabled>${item.qty}</button>
              <button class="btn btn-outline-secondary" onclick="window.changeCartQty(${part.id}, 1)">+</button>
            </div>
            <div class="fw-bold text-end" style="width:74px;">${formatBaht(lineTotal)}</div>
          </div>
        </div>
      `;
    })
    .join('');

  document.getElementById('posCartTotalQty').textContent = `${totalQty} ชิ้น`;
  document.getElementById('posCartTotalPrice').textContent = formatBaht(totalPrice);
  checkoutBtn.disabled = !canSell;
}

async function checkoutPOS() {
  if (!appState.cart.length) return;

  if (appState.dataSource === 'mysql' && window.ApiClient) {
    try {
      const payload = {
        items: appState.cart.map((c) => ({ part_id: c.partId, qty: c.qty })),
      };
      const res = await ApiClient.request('/transactions/sale', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      appState.cart = [];
      await loadLiveDataFromMySQL();
      showToast(
        `ตัดสต็อกขายหน้าร้านลง MySQL สำเร็จ ยอดสุทธิ <strong>${formatBaht(res.summary?.grand_total || 0)}</strong>`,
        'success'
      );
      if (res.summary?.rop_alerts_triggered > 0) {
        showToast(
          `<strong>แจ้งเตือน ROP Alert!</strong> มีสินค้า ${res.summary.rop_alerts_triggered} รายการต่ำกว่าจุดสั่งซื้อซ้ำ`,
          'danger'
        );
      }
    } catch (err) {
      showToast(err.message || 'ไม่สามารถตัดสต็อกขายได้', 'danger');
    }
    return;
  }

  let grandTotal = 0;
  let ropTriggered = [];

  for (const item of appState.cart) {
    const part = appState.parts.find((p) => p.id === item.partId);
    if (!part || part.stock_qty < item.qty) {
      showToast(`สต็อกไม่เพียงพอสำหรับ ${part?.sku || item.partId} (ยกเลิก Transaction)`, 'danger');
      return;
    }
  }

  for (const item of appState.cart) {
    const part = appState.parts.find((p) => p.id === item.partId);
    part.stock_qty -= item.qty;
    part.sold_30d += item.qty;
    grandTotal += part.sale_price * item.qty;
    if (part.stock_qty <= calculateROP(part)) {
      ropTriggered.push(part.part_name);
    }
  }

  appState.cart = [];
  renderAll();
  showToast(`ตัดสต็อกขายหน้าร้านสำเร็จ ยอดสุทธิ <strong>${formatBaht(grandTotal)}</strong>`, 'success');

  if (ropTriggered.length > 0) {
    showToast(
      `<strong>แจ้งเตือน ROP Alert!</strong> สินค้าต่ำกว่าจุดสั่งซื้อซ้ำ: ${ropTriggered.join(', ')}`,
      'danger'
    );
  }
}

// ----------------------------------------------------------------------------
// Navigation & Master Render
// ----------------------------------------------------------------------------
function switchSection(sectionId) {
  appState.activeSection = sectionId;

  document.querySelectorAll('.sidebar-link').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.section === sectionId);
  });

  document.querySelectorAll('.content-section').forEach((sec) => {
    sec.classList.toggle('d-none', sec.id !== `section-${sectionId}`);
  });

  const meta = SECTION_META[sectionId] || SECTION_META.overview;
  document.getElementById('headerTitle').textContent = meta.title;
  document.getElementById('headerSubtitle').textContent = meta.subtitle;

  if (sectionId === 'overview') {
    renderMovementChart('overviewMovementChart', 'overviewChart');
  } else if (sectionId === 'fastslow') {
    renderMovementChart('reportMovementChart', 'reportChart');
  }

  // Close mobile sidebar if open
  document.getElementById('argonSidebar').classList.remove('open');
  document.getElementById('sidebarBackdrop').classList.remove('show');
}

function renderAll() {
  renderRoleIndicators();
  renderKPIs();
  renderRopTables();
  renderPOS();
  renderFastSlowReportTable();

  if (appState.activeSection === 'overview') {
    renderMovementChart('overviewMovementChart', 'overviewChart');
  } else if (appState.activeSection === 'fastslow') {
    renderMovementChart('reportMovementChart', 'reportChart');
  }
}

// ----------------------------------------------------------------------------
// Event Wiring
// ----------------------------------------------------------------------------
document.addEventListener('DOMContentLoaded', () => {
  // Sidebar navigation
  document.querySelectorAll('.sidebar-link').forEach((btn) => {
    btn.addEventListener('click', () => switchSection(btn.dataset.section));
  });

  // Mobile sidebar drawer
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

  // ROP status filters
  document.querySelectorAll('[data-rop-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      appState.ropFilter = btn.dataset.ropFilter;
      document.querySelectorAll('[data-rop-filter]').forEach((b) => {
        b.classList.toggle('btn-navy', b === btn);
        b.classList.toggle('btn-outline-secondary', b !== btn);
      });
      renderRopTables();
    });
  });

  // POS Search & Checkout
  document.getElementById('posSearchInput').addEventListener('input', (e) => {
    appState.posSearch = e.target.value;
    renderPOS();
  });
  document.getElementById('posClearCartBtn').addEventListener('click', () => {
    appState.cart = [];
    renderCart();
  });
  document.getElementById('posCheckoutBtn').addEventListener('click', checkoutPOS);

  // Role Switcher Modal & RBAC Tab Quick Buttons
  const roleModalEl = document.getElementById('roleSwitchModal');
  const roleModal = new bootstrap.Modal(roleModalEl);

  document.getElementById('roleCardAdmin').addEventListener('click', () => {
    setRole('admin');
    roleModal.hide();
  });
  document.getElementById('roleCardSales').addEventListener('click', () => {
    setRole('sales');
    roleModal.hide();
  });
  document.getElementById('rbacQuickAdminBtn').addEventListener('click', () => setRole('admin'));
  document.getElementById('rbacQuickSalesBtn').addEventListener('click', () => setRole('sales'));

  renderAll();
  loadLiveDataFromMySQL();
});

async function loadLiveDataFromMySQL() {
  if (!window.ApiClient || !ApiClient.getToken()) {
    return;
  }

  try {
    const meRes = await ApiClient.request('/auth/me');
    const user = meRes.user;
    appState.user = user;
    appState.role = user.role;

    const requests = [
      ApiClient.request('/parts'),
      ApiClient.request('/reports/dashboard'),
    ];
    if (user.role === 'admin') {
      requests.push(ApiClient.request('/analytics/movement?days=30'));
    }

    const [partsRes, dashRes, movementRes] = await Promise.all(requests);
    appState.dashboardKpis = dashRes?.kpis || null;

    const soldMap = new Map();
    if (movementRes && Array.isArray(movementRes.data)) {
      movementRes.data.forEach((item) => soldMap.set(item.id, Number(item.total_sold_qty || 0)));
    }

    appState.parts = (partsRes.data || []).map((p) => ({
      id: p.id,
      sku: p.sku,
      part_name: p.part_name,
      car_model: p.car_model,
      rack_location: p.rack_location,
      cost_price: p.cost_price !== undefined ? Number(p.cost_price) : 0,
      sale_price: Number(p.sale_price),
      stock_qty: Number(p.stock_qty),
      avg_daily_demand: Number(p.avg_daily_demand),
      lead_time_days: Number(p.lead_time_days),
      safety_stock: Number(p.safety_stock),
      sold_30d: soldMap.has(p.id)
        ? soldMap.get(p.id)
        : Math.round(Number(p.avg_daily_demand || 0) * 30),
    }));

    appState.dataSource = 'mysql';
    renderAll();
  } catch (err) {
    appState.dataSource = 'demo';
    appState.dashboardKpis = null;
    showToast(`ไม่สามารถดึงข้อมูลจาก MySQL ได้ (${escapeHtml(err.message)}) — แสดงข้อมูลตัวอย่างแทน`, 'warning');
  }
}
