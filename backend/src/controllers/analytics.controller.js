const { pool } = require('../config/db');
const { sanitizePartForRole } = require('../utils/rop');

/**
 * GET /api/reports/dashboard
 * Role-aware KPI summary + ROP Alert list.
 */
async function getDashboardReport(req, res, next) {
  try {
    const isAdmin = req.user.role === 'admin';

    const [[inventoryStats]] = await pool.execute(`
      SELECT
        COUNT(*) AS total_skus,
        COALESCE(SUM(stock_qty), 0) AS total_stock_units,
        COALESCE(SUM(CASE WHEN stock_qty <= rop THEN 1 ELSE 0 END), 0) AS rop_alert_count,
        COALESCE(SUM(CASE WHEN stock_qty = 0 THEN 1 ELSE 0 END), 0) AS out_of_stock_count,
        COALESCE(SUM(stock_qty * sale_price), 0) AS total_retail_value,
        COALESCE(SUM(stock_qty * cost_price), 0) AS total_cost_value
      FROM parts
    `);

    const [[todaySales]] = await pool.execute(`
      SELECT
        COUNT(*) AS today_sale_tx_count,
        COALESCE(SUM(ABS(t.qty_change)), 0) AS today_units_sold,
        COALESCE(SUM(ABS(t.qty_change) * p.sale_price), 0) AS today_revenue
      FROM stock_transactions t
      INNER JOIN parts p ON p.id = t.part_id
      WHERE t.tx_type = 'SALE' AND DATE(t.created_at) = CURDATE()
    `);

    const [[last30dSales]] = await pool.execute(`
      SELECT
        COALESCE(SUM(ABS(t.qty_change)), 0) AS units_sold_30d,
        COALESCE(SUM(ABS(t.qty_change) * p.sale_price), 0) AS revenue_30d
      FROM stock_transactions t
      INNER JOIN parts p ON p.id = t.part_id
      WHERE t.tx_type = 'SALE' AND t.created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
    `);

    const alertColumns = isAdmin
      ? 'id, sku, part_name, car_model, rack_location, cost_price, sale_price, stock_qty, avg_daily_demand, lead_time_days, safety_stock, rop, updated_at'
      : 'id, sku, part_name, car_model, rack_location, sale_price, stock_qty, avg_daily_demand, lead_time_days, safety_stock, rop, updated_at';

    const [alertRows] = await pool.execute(`
      SELECT ${alertColumns}
      FROM parts
      WHERE stock_qty <= rop
      ORDER BY (stock_qty = 0) DESC, (CAST(rop AS SIGNED) - CAST(stock_qty AS SIGNED)) DESC, part_name ASC
    `);

    const kpis = {
      total_skus: Number(inventoryStats.total_skus),
      total_stock_units: Number(inventoryStats.total_stock_units),
      rop_alert_count: Number(inventoryStats.rop_alert_count),
      out_of_stock_count: Number(inventoryStats.out_of_stock_count),
      today_sale_tx_count: Number(todaySales.today_sale_tx_count),
      today_units_sold: Number(todaySales.today_units_sold),
      today_revenue: Number(todaySales.today_revenue),
      units_sold_30d: Number(last30dSales.units_sold_30d),
      revenue_30d: Number(last30dSales.revenue_30d),
      total_retail_value: Number(inventoryStats.total_retail_value),
    };

    if (isAdmin) {
      kpis.total_cost_value = Number(inventoryStats.total_cost_value);
      kpis.estimated_stock_margin = Number(
        (kpis.total_retail_value - kpis.total_cost_value).toFixed(2)
      );
    }

    return res.json({
      success: true,
      role: req.user.role,
      kpis,
      rop_alerts: alertRows.map((row) => sanitizePartForRole(row, req.user.role)),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/analytics/movement?days=30 (and alias GET /api/reports/fast-slow-moving?days=30)
 * Classify automotive parts into Fast-moving and Slow-moving from the last 30 days of sales.
 * RBAC: admin only
 */
async function getMovementAnalytics(req, res, next) {
  try {
    const days = Math.min(365, Math.max(7, Math.trunc(Number(req.query.days) || 30)));

    const [rows] = await pool.execute(
      `SELECT
        p.id,
        p.sku,
        p.part_name,
        p.car_model,
        p.rack_location,
        p.cost_price,
        p.sale_price,
        p.stock_qty,
        p.avg_daily_demand,
        p.rop,
        COALESCE(SUM(CASE WHEN t.tx_type = 'SALE' THEN ABS(t.qty_change) ELSE 0 END), 0) AS total_sold_qty,
        COALESCE(SUM(CASE WHEN t.tx_type = 'SALE' THEN ABS(t.qty_change) * p.sale_price ELSE 0 END), 0) AS total_revenue,
        COALESCE(SUM(CASE WHEN t.tx_type = 'SALE' THEN ABS(t.qty_change) * (p.sale_price - p.cost_price) ELSE 0 END), 0) AS total_profit,
        COUNT(CASE WHEN t.tx_type = 'SALE' THEN 1 END) AS sale_order_count
      FROM parts p
      LEFT JOIN stock_transactions t
        ON t.part_id = p.id
       AND t.tx_type = 'SALE'
       AND t.created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
      GROUP BY p.id
      ORDER BY total_sold_qty DESC, p.avg_daily_demand DESC`,
      [days]
    );

    const items = rows.map((row) => {
      const totalSold = Number(row.total_sold_qty);
      const actualDailyAvg = Number((totalSold / days).toFixed(2));
      const stockQty = Number(row.stock_qty);
      const turnoverRate = stockQty > 0 ? Number((totalSold / stockQty).toFixed(2)) : totalSold;

      // Classify velocity from 30-day sales (Fast-moving vs Medium vs Slow-moving)
      let movement_class = 'SLOW';
      let movement_label = 'หมุนช้า (Slow Moving)';

      if (totalSold >= 25 || actualDailyAvg >= 1.0) {
        movement_class = 'FAST';
        movement_label = 'หมุนเร็ว (Fast Moving)';
      } else if (totalSold >= 10 || actualDailyAvg >= 0.4) {
        movement_class = 'MEDIUM';
        movement_label = 'ปานกลาง (Medium Moving)';
      }

      return {
        id: row.id,
        sku: row.sku,
        part_name: row.part_name,
        car_model: row.car_model,
        rack_location: row.rack_location,
        cost_price: Number(row.cost_price),
        sale_price: Number(row.sale_price),
        stock_qty: stockQty,
        rop: Number(row.rop),
        is_rop_alert: stockQty <= Number(row.rop),
        avg_daily_demand: Number(row.avg_daily_demand),
        actual_daily_avg: actualDailyAvg,
        total_sold_qty: totalSold,
        total_revenue: Number(Number(row.total_revenue).toFixed(2)),
        total_profit: Number(Number(row.total_profit).toFixed(2)),
        sale_order_count: Number(row.sale_order_count),
        turnover_rate: turnoverRate,
        movement_class,
        movement_label,
      };
    });

    const fastMoving = items.filter((i) => i.movement_class === 'FAST');
    const mediumMoving = items.filter((i) => i.movement_class === 'MEDIUM');
    const slowMoving = items.filter((i) => i.movement_class === 'SLOW');

    return res.json({
      success: true,
      period_days: days,
      summary: {
        total_skus: items.length,
        total_units_sold: items.reduce((s, i) => s + i.total_sold_qty, 0),
        fast_count: fastMoving.length,
        medium_count: mediumMoving.length,
        slow_count: slowMoving.length,
        fast_units_sold: fastMoving.reduce((s, i) => s + i.total_sold_qty, 0),
        medium_units_sold: mediumMoving.reduce((s, i) => s + i.total_sold_qty, 0),
        slow_units_sold: slowMoving.reduce((s, i) => s + i.total_sold_qty, 0),
      },
      fast_moving: fastMoving,
      medium_moving: mediumMoving,
      slow_moving: slowMoving,
      data: items,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getDashboardReport,
  getMovementAnalytics,
};
