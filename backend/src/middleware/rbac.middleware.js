/**
 * Recursively remove `cost_price` from any plain object or array payload.
 * Preserves Date instances and primitives untouched.
 *
 * @param {any} data
 * @returns {any}
 */
function stripCostPriceDeep(data) {
  if (Array.isArray(data)) {
    return data.map(stripCostPriceDeep);
  }
  if (data !== null && typeof data === 'object' && !(data instanceof Date)) {
    const cleaned = {};
    for (const [key, value] of Object.entries(data)) {
      if (key === 'cost_price') continue;
      cleaned[key] = stripCostPriceDeep(value);
    }
    return cleaned;
  }
  return data;
}

/**
 * RBAC Middleware: Restrict route access to specified roles ('admin', 'inventory', 'sales')
 * and automatically strip `cost_price` from JSON responses whenever caller is not 'admin'.
 *
 * @param  {...('admin'|'inventory'|'sales')} allowedRoles
 */
function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'ยังไม่ได้ยืนยันตัวตน',
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `สิทธิ์การใช้งานไม่เพียงพอ (บทบาท '${req.user.role}' ไม่มีสิทธิ์เข้าถึง ต้องการ: ${allowedRoles.join(', ')})`,
      });
    }

    // Automatically filter out `cost_price` for any non-admin role (inventory / sales)
    if (req.user.role !== 'admin' && !res.__costPriceFilterAttached) {
      const originalJson = res.json.bind(res);
      res.__costPriceFilterAttached = true;
      res.json = (body) => originalJson(stripCostPriceDeep(body));
    }

    return next();
  };
}

module.exports = {
  authorizeRoles,
  stripCostPriceDeep,
};
