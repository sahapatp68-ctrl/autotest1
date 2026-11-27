const { pool } = require('../config/db');
const { calculateROP, sanitizePartForRole } = require('../utils/rop');

/**
 * POST /api/transactions/sale
 * Deduct stock inside a MySQL Transaction (BEGIN / SELECT ... FOR UPDATE / COMMIT / ROLLBACK),
 * insert log into `stock_transactions`, recalculate `rop`, and return `alert: true` if `stock_after <= rop`.
 *
 * Accepts either:
 *   { part_id: 1, qty: 2 }
 * or batch cart:
 *   { items: [{ part_id: 1, qty: 2 }, { part_id: 4, qty: 1 }] }
 */
async function recordSale(req, res, next) {
  const body = req.body || {};
  let rawItems = [];

  if (Array.isArray(body.items) && body.items.length > 0) {
    rawItems = body.items;
  } else if (body.part_id !== undefined && body.qty !== undefined) {
    rawItems = [{ part_id: body.part_id, qty: body.qty }];
  } else {
    return res.status(400).json({
      success: false,
      message: 'กรุณาระบุรายการสินค้าที่ต้องการขาย (part_id และ qty หรือ items[])',
    });
  }

  // Merge duplicate part_ids in the same cart and validate quantities
  const mergedMap = new Map();
  for (const item of rawItems) {
    const partId = Number(item.part_id);
    const qty = Math.trunc(Number(item.qty));
    if (!Number.isInteger(partId) || partId <= 0 || !Number.isInteger(qty) || qty <= 0) {
      return res.status(400).json({
        success: false,
        message: 'รหัสสินค้า (part_id) และจำนวนขาย (qty) ต้องเป็นจำนวนเต็มมากกว่า 0',
      });
    }
    mergedMap.set(partId, (mergedMap.get(partId) || 0) + qty);
  }

  // Lock rows in ascending part_id order to prevent deadlocks
  const items = Array.from(mergedMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([part_id, qty]) => ({ part_id, qty }));

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const receiptItems = [];
    let grandTotal = 0;

    for (const item of items) {
      const [rows] = await conn.execute(
        'SELECT * FROM parts WHERE id = ? FOR UPDATE',
        [item.part_id]
      );

      if (rows.length === 0) {
        const err = new Error(`ไม่พบอะไหล่รหัส ID: ${item.part_id}`);
        err.statusCode = 404;
        throw err;
      }

      const part = rows[0];
      const stockBefore = Number(part.stock_qty);
      const stockAfter = stockBefore - item.qty;

      if (stockAfter < 0) {
        const err = new Error(
          `สต็อกไม่เพียงพอสำหรับ ${part.sku} (${part.part_name}) — คงเหลือ ${stockBefore} ชิ้น ต้องการขาย ${item.qty} ชิ้น`
        );
        err.statusCode = 409;
        throw err;
      }

      // Recalculate ROP and update stock_qty + rop atomically
      const recalculatedRop = calculateROP(
        part.avg_daily_demand,
        part.lead_time_days,
        part.safety_stock
      );

      await conn.execute(
        'UPDATE parts SET stock_qty = ?, rop = ? WHERE id = ?',
        [stockAfter, recalculatedRop, part.id]
      );

      // Record stock movement in stock_transactions
      const [txResult] = await conn.execute(
        `INSERT INTO stock_transactions
          (part_id, user_id, tx_type, qty_change, stock_before, stock_after)
         VALUES (?, ?, 'SALE', ?, ?, ?)`,
        [part.id, req.user.userId, -item.qty, stockBefore, stockAfter]
      );

      const lineTotal = Number((Number(part.sale_price) * item.qty).toFixed(2));
      grandTotal += lineTotal;

      const updatedPart = sanitizePartForRole(
        { ...part, stock_qty: stockAfter, rop: recalculatedRop },
        req.user.role
      );
      const isAlert = stockAfter <= recalculatedRop;

      receiptItems.push({
        transaction_id: txResult.insertId,
        part: updatedPart,
        qty_sold: item.qty,
        unit_sale_price: Number(part.sale_price),
        line_total: lineTotal,
        stock_before: stockBefore,
        stock_after: stockAfter,
        rop: recalculatedRop,
        alert: isAlert,
        rop_alert_triggered: isAlert,
      });
    }

    await conn.commit();

    const triggeredAlerts = receiptItems.filter((i) => i.alert);
    const anyAlert = triggeredAlerts.length > 0;
    const singleItem = receiptItems.length === 1 ? receiptItems[0] : null;

    return res.status(201).json({
      success: true,
      message: anyAlert
        ? 'บันทึกการขายและตัดสต็อกสำเร็จ (แจ้งเตือน: สินค้าถึงจุดสั่งซื้อซ้ำ ROP)'
        : 'บันทึกการขายและตัดสต็อกสำเร็จ',
      alert: anyAlert,
      ...(singleItem
        ? {
            part_id: singleItem.part.id,
            sku: singleItem.part.sku,
            stock_before: singleItem.stock_before,
            stock_after: singleItem.stock_after,
            rop: singleItem.rop,
          }
        : {}),
      summary: {
        sold_by: req.user.full_name || req.user.username,
        total_items: receiptItems.reduce((sum, i) => sum + i.qty_sold, 0),
        grand_total: Number(grandTotal.toFixed(2)),
        rop_alerts_triggered: triggeredAlerts.length,
        timestamp: new Date().toISOString(),
      },
      items: receiptItems,
    });
  } catch (err) {
    await conn.rollback();
    return next(err);
  } finally {
    conn.release();
  }
}

/**
 * POST /api/transactions/restock
 * Receive stock into warehouse inside a MySQL Transaction, update lead_time_days,
 * and recalculate ROP.
 *
 * Accepts: { part_id, qty, lead_time_days } (also accepts `actual_lead_time_days` alias)
 */
async function recordRestock(req, res, next) {
  const { part_id, qty, lead_time_days, actual_lead_time_days } = req.body || {};
  const partId = Number(part_id);
  const restockQty = Math.trunc(Number(qty));

  if (!Number.isInteger(partId) || partId <= 0 || !Number.isInteger(restockQty) || restockQty <= 0) {
    return res.status(400).json({
      success: false,
      message: 'กรุณาระบุ part_id และจำนวนรับเข้า (qty) ที่มากกว่า 0',
    });
  }

  const rawLeadTime = lead_time_days !== undefined ? lead_time_days : actual_lead_time_days;
  let parsedLeadTime = null;
  if (rawLeadTime !== undefined && rawLeadTime !== null && rawLeadTime !== '') {
    parsedLeadTime = Math.trunc(Number(rawLeadTime));
    if (Number.isNaN(parsedLeadTime) || parsedLeadTime < 0) {
      return res.status(400).json({
        success: false,
        message: 'lead_time_days ต้องเป็นจำนวนเต็มไม่ติดลบ',
      });
    }
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.execute('SELECT * FROM parts WHERE id = ? FOR UPDATE', [partId]);
    if (rows.length === 0) {
      const err = new Error('ไม่พบข้อมูลอะไหล่');
      err.statusCode = 404;
      throw err;
    }

    const part = rows[0];
    const stockBefore = Number(part.stock_qty);
    const stockAfter = stockBefore + restockQty;
    const finalLeadTime = parsedLeadTime !== null ? parsedLeadTime : Number(part.lead_time_days);
    const newRop = calculateROP(part.avg_daily_demand, finalLeadTime, part.safety_stock);

    await conn.execute(
      'UPDATE parts SET stock_qty = ?, lead_time_days = ?, rop = ? WHERE id = ?',
      [stockAfter, finalLeadTime, newRop, part.id]
    );

    const [txResult] = await conn.execute(
      `INSERT INTO stock_transactions
        (part_id, user_id, tx_type, qty_change, stock_before, stock_after)
       VALUES (?, ?, 'RESTOCK', ?, ?, ?)`,
      [part.id, req.user.userId, restockQty, stockBefore, stockAfter]
    );

    await conn.commit();

    const updatedPart = sanitizePartForRole(
      { ...part, stock_qty: stockAfter, lead_time_days: finalLeadTime, rop: newRop },
      req.user.role
    );
    const isAlert = stockAfter <= newRop;

    return res.status(201).json({
      success: true,
      message: `รับเข้าสต็อก ${part.sku} จำนวน +${restockQty} ชิ้นสำเร็จ (Lead Time: ${finalLeadTime} วัน, ROP ใหม่: ${newRop} ชิ้น)`,
      alert: isAlert,
      rop: newRop,
      lead_time_days: finalLeadTime,
      transaction: {
        id: txResult.insertId,
        part_id: part.id,
        tx_type: 'RESTOCK',
        qty_change: restockQty,
        stock_before: stockBefore,
        stock_after: stockAfter,
      },
      part: updatedPart,
    });
  } catch (err) {
    await conn.rollback();
    return next(err);
  } finally {
    conn.release();
  }
}

/**
 * GET /api/transactions
 * List stock transaction history.
 */
async function listTransactions(req, res, next) {
  try {
    const { type = '', part_id = '', limit = '50' } = req.query;
    const safeLimit = Math.min(200, Math.max(1, Math.trunc(Number(limit) || 50)));

    const conditions = [];
    const params = [];

    if (type === 'SALE' || type === 'RESTOCK') {
      conditions.push('t.tx_type = ?');
      params.push(type);
    }

    if (part_id && Number.isInteger(Number(part_id))) {
      conditions.push('t.part_id = ?');
      params.push(Number(part_id));
    }

    if (req.user.role === 'sales') {
      conditions.push("t.tx_type = 'SALE'");
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const sql = `
      SELECT
        t.id,
        t.part_id,
        p.sku,
        p.part_name,
        p.rack_location,
        p.sale_price,
        t.user_id,
        u.username,
        u.full_name AS actor_name,
        u.role AS actor_role,
        t.tx_type,
        t.qty_change,
        t.stock_before,
        t.stock_after,
        t.created_at
      FROM stock_transactions t
      INNER JOIN parts p ON p.id = t.part_id
      INNER JOIN users u ON u.id = t.user_id
      ${whereClause}
      ORDER BY t.created_at DESC, t.id DESC
      LIMIT ${safeLimit}
    `;

    const [rows] = await pool.execute(sql, params);

    return res.json({
      success: true,
      count: rows.length,
      data: rows,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  recordSale,
  recordRestock,
  listTransactions,
};
