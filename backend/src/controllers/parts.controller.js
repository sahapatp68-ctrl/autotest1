const { pool } = require('../config/db');
const { calculateROP, sanitizePartForRole } = require('../utils/rop');

/**
 * GET /api/parts
 * Search and list automotive parts.
 */
async function listParts(req, res, next) {
  try {
    const { search = '', rack = '', alertOnly = 'false' } = req.query;
    const isAdmin = req.user.role === 'admin';

    const columns = isAdmin
      ? 'id, sku, part_name, car_model, rack_location, cost_price, sale_price, stock_qty, avg_daily_demand, lead_time_days, safety_stock, rop, updated_at'
      : 'id, sku, part_name, car_model, rack_location, sale_price, stock_qty, avg_daily_demand, lead_time_days, safety_stock, rop, updated_at';

    const conditions = [];
    const params = [];

    if (String(search).trim()) {
      const like = `%${String(search).trim()}%`;
      conditions.push('(sku LIKE ? OR part_name LIKE ? OR car_model LIKE ? OR rack_location LIKE ?)');
      params.push(like, like, like, like);
    }

    if (String(rack).trim()) {
      conditions.push('rack_location LIKE ?');
      params.push(`%${String(rack).trim()}%`);
    }

    if (String(alertOnly).toLowerCase() === 'true') {
      conditions.push('stock_qty <= rop');
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `
      SELECT ${columns}
      FROM parts
      ${whereClause}
      ORDER BY (stock_qty <= rop) DESC, (CAST(rop AS SIGNED) - CAST(stock_qty AS SIGNED)) DESC, part_name ASC
    `;

    const [rows] = await pool.execute(sql, params);
    const data = rows.map((row) => sanitizePartForRole(row, req.user.role));

    return res.json({
      success: true,
      count: data.length,
      alert_count: data.filter((p) => p.is_rop_alert).length,
      data,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/parts/alerts
 * List parts where stock_qty <= rop.
 */
async function listRopAlerts(req, res, next) {
  try {
    const isAdmin = req.user.role === 'admin';
    const columns = isAdmin
      ? 'id, sku, part_name, car_model, rack_location, cost_price, sale_price, stock_qty, avg_daily_demand, lead_time_days, safety_stock, rop, updated_at'
      : 'id, sku, part_name, car_model, rack_location, sale_price, stock_qty, avg_daily_demand, lead_time_days, safety_stock, rop, updated_at';

    const [rows] = await pool.execute(
      `SELECT ${columns}
       FROM parts
       WHERE stock_qty <= rop
       ORDER BY (stock_qty = 0) DESC, (CAST(rop AS SIGNED) - CAST(stock_qty AS SIGNED)) DESC, part_name ASC`
    );

    const data = rows.map((row) => sanitizePartForRole(row, req.user.role));

    return res.json({
      success: true,
      count: data.length,
      data,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/parts/:id
 */
async function getPartById(req, res, next) {
  try {
    const partId = Number(req.params.id);
    if (!Number.isInteger(partId) || partId <= 0) {
      return res.status(400).json({ success: false, message: 'รหัสสินค้าไม่ถูกต้อง' });
    }

    const isAdmin = req.user.role === 'admin';
    const columns = isAdmin
      ? 'id, sku, part_name, car_model, rack_location, cost_price, sale_price, stock_qty, avg_daily_demand, lead_time_days, safety_stock, rop, updated_at'
      : 'id, sku, part_name, car_model, rack_location, sale_price, stock_qty, avg_daily_demand, lead_time_days, safety_stock, rop, updated_at';

    const [rows] = await pool.execute(`SELECT ${columns} FROM parts WHERE id = ? LIMIT 1`, [partId]);
    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'ไม่พบข้อมูลอะไหล่' });
    }

    return res.json({
      success: true,
      data: sanitizePartForRole(rows[0], req.user.role),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/parts (admin only)
 */
async function createPart(req, res, next) {
  try {
    const {
      sku,
      part_name,
      car_model,
      rack_location,
      cost_price = 0,
      sale_price = 0,
      stock_qty = 0,
      avg_daily_demand = 0,
      lead_time_days = 1,
      safety_stock = 0,
    } = req.body || {};

    if (!sku || !part_name || !car_model || !rack_location) {
      return res.status(400).json({
        success: false,
        message: 'กรุณากรอกข้อมูลที่จำเป็น: sku, part_name, car_model, rack_location',
      });
    }

    const parsedCost = Number(cost_price);
    const parsedSale = Number(sale_price);
    const parsedStock = Math.trunc(Number(stock_qty));
    const parsedDemand = Number(avg_daily_demand);
    const parsedLeadTime = Math.trunc(Number(lead_time_days));
    const parsedSafety = Math.trunc(Number(safety_stock));

    if (
      Number.isNaN(parsedCost) || parsedCost < 0 ||
      Number.isNaN(parsedSale) || parsedSale < 0 ||
      Number.isNaN(parsedStock) || parsedStock < 0 ||
      Number.isNaN(parsedDemand) || parsedDemand < 0 ||
      Number.isNaN(parsedLeadTime) || parsedLeadTime < 0 ||
      Number.isNaN(parsedSafety) || parsedSafety < 0
    ) {
      return res.status(400).json({
        success: false,
        message: 'ค่าตัวเลขราคา สต็อก และพารามิเตอร์ ROP ต้องไม่ติดลบ',
      });
    }

    const rop = calculateROP(parsedDemand, parsedLeadTime, parsedSafety);

    const [result] = await pool.execute(
      `INSERT INTO parts
        (sku, part_name, car_model, rack_location, cost_price, sale_price, stock_qty, avg_daily_demand, lead_time_days, safety_stock, rop)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        String(sku).trim().toUpperCase(),
        String(part_name).trim(),
        String(car_model).trim(),
        String(rack_location).trim().toUpperCase(),
        parsedCost,
        parsedSale,
        parsedStock,
        parsedDemand,
        parsedLeadTime,
        parsedSafety,
        rop,
      ]
    );

    const [rows] = await pool.execute('SELECT * FROM parts WHERE id = ?', [result.insertId]);

    return res.status(201).json({
      success: true,
      message: 'เพิ่มรายการอะไหล่สำเร็จ',
      data: sanitizePartForRole(rows[0], req.user.role),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PUT /api/parts/:id (admin only)
 */
async function updatePart(req, res, next) {
  try {
    const partId = Number(req.params.id);
    if (!Number.isInteger(partId) || partId <= 0) {
      return res.status(400).json({ success: false, message: 'รหัสสินค้าไม่ถูกต้อง' });
    }

    const [existingRows] = await pool.execute('SELECT * FROM parts WHERE id = ? LIMIT 1', [partId]);
    if (existingRows.length === 0) {
      return res.status(404).json({ success: false, message: 'ไม่พบข้อมูลอะไหล่' });
    }

    const current = existingRows[0];
    const body = req.body || {};

    const sku = body.sku !== undefined ? String(body.sku).trim().toUpperCase() : current.sku;
    const part_name = body.part_name !== undefined ? String(body.part_name).trim() : current.part_name;
    const car_model = body.car_model !== undefined ? String(body.car_model).trim() : current.car_model;
    const rack_location = body.rack_location !== undefined ? String(body.rack_location).trim().toUpperCase() : current.rack_location;
    const cost_price = body.cost_price !== undefined ? Number(body.cost_price) : Number(current.cost_price);
    const sale_price = body.sale_price !== undefined ? Number(body.sale_price) : Number(current.sale_price);
    const avg_daily_demand = body.avg_daily_demand !== undefined ? Number(body.avg_daily_demand) : Number(current.avg_daily_demand);
    const lead_time_days = body.lead_time_days !== undefined ? Math.trunc(Number(body.lead_time_days)) : Number(current.lead_time_days);
    const safety_stock = body.safety_stock !== undefined ? Math.trunc(Number(body.safety_stock)) : Number(current.safety_stock);

    if (
      !sku || !part_name || !car_model || !rack_location ||
      cost_price < 0 || sale_price < 0 || avg_daily_demand < 0 ||
      lead_time_days < 0 || safety_stock < 0 ||
      Number.isNaN(cost_price) || Number.isNaN(sale_price) ||
      Number.isNaN(avg_daily_demand) || Number.isNaN(lead_time_days) || Number.isNaN(safety_stock)
    ) {
      return res.status(400).json({
        success: false,
        message: 'ข้อมูลที่ส่งมาไม่ถูกต้องหรือมีค่าติดลบ',
      });
    }

    const rop = calculateROP(avg_daily_demand, lead_time_days, safety_stock);

    await pool.execute(
      `UPDATE parts
       SET sku = ?, part_name = ?, car_model = ?, rack_location = ?,
           cost_price = ?, sale_price = ?, avg_daily_demand = ?,
           lead_time_days = ?, safety_stock = ?, rop = ?
       WHERE id = ?`,
      [sku, part_name, car_model, rack_location, cost_price, sale_price, avg_daily_demand, lead_time_days, safety_stock, rop, partId]
    );

    const [updatedRows] = await pool.execute('SELECT * FROM parts WHERE id = ?', [partId]);

    return res.json({
      success: true,
      message: 'อัปเดตข้อมูลอะไหล่และคำนวณ ROP ใหม่สำเร็จ',
      data: sanitizePartForRole(updatedRows[0], req.user.role),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PATCH /api/parts/:id/lead-time (admin, inventory)
 */
async function updateLeadTime(req, res, next) {
  try {
    const partId = Number(req.params.id);
    if (!Number.isInteger(partId) || partId <= 0) {
      return res.status(400).json({ success: false, message: 'รหัสสินค้าไม่ถูกต้อง' });
    }

    const { lead_time_days, rack_location } = req.body || {};
    const parsedLeadTime = Math.trunc(Number(lead_time_days));

    if (lead_time_days === undefined || Number.isNaN(parsedLeadTime) || parsedLeadTime < 0) {
      return res.status(400).json({
        success: false,
        message: 'กรุณาระบุ lead_time_days ที่เป็นจำนวนเต็มไม่ติดลบ',
      });
    }

    const [existingRows] = await pool.execute('SELECT * FROM parts WHERE id = ? LIMIT 1', [partId]);
    if (existingRows.length === 0) {
      return res.status(404).json({ success: false, message: 'ไม่พบข้อมูลอะไหล่' });
    }

    const current = existingRows[0];
    const newRack = rack_location !== undefined && String(rack_location).trim()
      ? String(rack_location).trim().toUpperCase()
      : current.rack_location;

    const newRop = calculateROP(current.avg_daily_demand, parsedLeadTime, current.safety_stock);

    await pool.execute(
      'UPDATE parts SET lead_time_days = ?, rack_location = ?, rop = ? WHERE id = ?',
      [parsedLeadTime, newRack, newRop, partId]
    );

    const [updatedRows] = await pool.execute('SELECT * FROM parts WHERE id = ?', [partId]);

    return res.json({
      success: true,
      message: `อัปเดต Lead Time เป็น ${parsedLeadTime} วัน และคำนวณ ROP ใหม่เป็น ${newRop} ชิ้น`,
      data: sanitizePartForRole(updatedRows[0], req.user.role),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * DELETE /api/parts/:id (admin only)
 */
async function deletePart(req, res, next) {
  try {
    const partId = Number(req.params.id);
    if (!Number.isInteger(partId) || partId <= 0) {
      return res.status(400).json({ success: false, message: 'รหัสสินค้าไม่ถูกต้อง' });
    }

    try {
      const [result] = await pool.execute('DELETE FROM parts WHERE id = ?', [partId]);
      if (result.affectedRows === 0) {
        return res.status(404).json({ success: false, message: 'ไม่พบข้อมูลอะไหล่' });
      }
      return res.json({ success: true, message: 'ลบรายการอะไหล่สำเร็จ' });
    } catch (err) {
      if (err.code === 'ER_ROW_IS_REFERENCED_2') {
        return res.status(409).json({
          success: false,
          message: 'ไม่สามารถลบอะไหล่ที่มีประวัติการซื้อ-ขายสต็อกแล้วได้',
        });
      }
      throw err;
    }
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listParts,
  listRopAlerts,
  getPartById,
  createPart,
  updatePart,
  updateLeadTime,
  deletePart,
};
