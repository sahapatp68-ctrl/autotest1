/**
 * Calculate Reorder Point (ROP) using the formula:
 * ROP = Math.ceil((avgDailyDemand * leadTime) + safetyStock)
 *
 * @param {number} avgDailyDemand
 * @param {number} leadTime
 * @param {number} safetyStock
 * @returns {number}
 */
function calculateROP(avgDailyDemand, leadTime, safetyStock) {
  const demand = Math.max(0, Number(avgDailyDemand) || 0);
  const lt = Math.max(0, Number(leadTime) || 0);
  const ss = Math.max(0, Number(safetyStock) || 0);
  return Math.ceil((demand * lt) + ss);
}

/**
 * Evaluate ROP alert status for a part record.
 * Alert triggers whenever stock_qty <= rop.
 *
 * @param {object} part
 * @returns {object}
 */
function evaluateRopAlert(part) {
  const stockQty = Number(part.stock_qty ?? 0);
  const rop = Number(part.rop ?? calculateROP(part.avg_daily_demand, part.lead_time_days, part.safety_stock));
  const avgDailyDemand = Number(part.avg_daily_demand ?? 0);
  const leadTimeDays = Number(part.lead_time_days ?? 0);
  const safetyStock = Number(part.safety_stock ?? 0);

  const isRopAlert = stockQty <= rop;
  let alertLevel = 'NORMAL';
  let alertLabel = 'ปกติ';

  if (stockQty === 0) {
    alertLevel = 'OUT_OF_STOCK';
    alertLabel = 'สินค้าหมดสต็อก';
  } else if (isRopAlert) {
    alertLevel = 'ROP_ALERT';
    alertLabel = 'ถึงจุดสั่งซื้อซ้ำ (ROP)';
  }

  // Suggested restock quantity to bring stock back up to (ROP + 14 days demand) or at least cover deficit
  const targetStock = Math.ceil(rop + (avgDailyDemand * Math.max(leadTimeDays, 7)));
  const recommendedOrderQty = isRopAlert ? Math.max(1, targetStock - stockQty) : 0;
  const daysOfCover = avgDailyDemand > 0 ? Number((stockQty / avgDailyDemand).toFixed(1)) : null;

  return {
    ...part,
    stock_qty: stockQty,
    avg_daily_demand: avgDailyDemand,
    lead_time_days: leadTimeDays,
    safety_stock: safetyStock,
    rop,
    is_rop_alert: isRopAlert,
    alert_level: alertLevel,
    alert_label: alertLabel,
    rop_deficit: isRopAlert ? Math.max(0, rop - stockQty) : 0,
    recommended_order_qty: recommendedOrderQty,
    days_of_cover: daysOfCover,
  };
}

/**
 * Strip sensitive financial fields based on RBAC role.
 * Strictly removes `cost_price` for `sales` (and non-admin roles if needed).
 *
 * @param {object} part
 * @param {string} role
 * @returns {object}
 */
function sanitizePartForRole(part, role) {
  const enriched = evaluateRopAlert(part);
  if (role !== 'admin') {
    const { cost_price, ...safePart } = enriched;
    return safePart;
  }
  return enriched;
}

module.exports = {
  calculateROP,
  evaluateRopAlert,
  sanitizePartForRole,
};
