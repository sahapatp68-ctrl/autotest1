const { pool } = require('../config/db');
const { hashPassword } = require('../utils/password');

const ALLOWED_ROLES = ['admin', 'inventory', 'sales'];

async function listUsers(req, res, next) {
  try {
    const [rows] = await pool.execute(
      'SELECT id, username, role, full_name, created_at FROM users ORDER BY id ASC'
    );
    return res.json({
      success: true,
      count: rows.length,
      data: rows,
    });
  } catch (err) {
    return next(err);
  }
}

async function createUser(req, res, next) {
  try {
    const { username, password, role = 'sales', full_name } = req.body || {};

    if (!username || !password || !full_name) {
      return res.status(400).json({
        success: false,
        message: 'กรุณากรอก username, password และ full_name',
      });
    }

    if (!ALLOWED_ROLES.includes(role)) {
      return res.status(400).json({
        success: false,
        message: `role ไม่ถูกต้อง (อนุญาตเฉพาะ: ${ALLOWED_ROLES.join(', ')})`,
      });
    }

    if (String(password).length < 6) {
      return res.status(400).json({
        success: false,
        message: 'รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร',
      });
    }

    const passwordHash = await hashPassword(String(password));

    const [result] = await pool.execute(
      'INSERT INTO users (username, password_hash, role, full_name) VALUES (?, ?, ?, ?)',
      [String(username).trim(), passwordHash, role, String(full_name).trim()]
    );

    const [rows] = await pool.execute(
      'SELECT id, username, role, full_name, created_at FROM users WHERE id = ?',
      [result.insertId]
    );

    return res.status(201).json({
      success: true,
      message: 'สร้างบัญชีผู้ใช้งานสำเร็จ',
      data: rows[0],
    });
  } catch (err) {
    return next(err);
  }
}

async function updateUser(req, res, next) {
  try {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ success: false, message: 'รหัสผู้ใช้ไม่ถูกต้อง' });
    }

    const [existingRows] = await pool.execute(
      'SELECT id, username, role, full_name FROM users WHERE id = ? LIMIT 1',
      [userId]
    );

    if (existingRows.length === 0) {
      return res.status(404).json({ success: false, message: 'ไม่พบผู้ใช้งาน' });
    }

    const current = existingRows[0];
    const { full_name, role, password } = req.body || {};

    const nextFullName = full_name !== undefined ? String(full_name).trim() : current.full_name;
    const nextRole = role !== undefined ? role : current.role;

    if (!nextFullName) {
      return res.status(400).json({ success: false, message: 'ชื่อ-นามสกุลห้ามว่าง' });
    }

    if (!ALLOWED_ROLES.includes(nextRole)) {
      return res.status(400).json({
        success: false,
        message: `role ไม่ถูกต้อง (อนุญาตเฉพาะ: ${ALLOWED_ROLES.join(', ')})`,
      });
    }

    if (userId === req.user.userId && nextRole !== 'admin') {
      return res.status(400).json({
        success: false,
        message: 'ไม่สามารถลดสิทธิ์บัญชี Admin ที่กำลังใช้งานอยู่ได้',
      });
    }

    if (password !== undefined && String(password).length > 0) {
      if (String(password).length < 6) {
        return res.status(400).json({
          success: false,
          message: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร',
        });
      }
      const newHash = await hashPassword(String(password));
      await pool.execute(
        'UPDATE users SET full_name = ?, role = ?, password_hash = ? WHERE id = ?',
        [nextFullName, nextRole, newHash, userId]
      );
    } else {
      await pool.execute(
        'UPDATE users SET full_name = ?, role = ? WHERE id = ?',
        [nextFullName, nextRole, userId]
      );
    }

    const [updatedRows] = await pool.execute(
      'SELECT id, username, role, full_name, created_at FROM users WHERE id = ?',
      [userId]
    );

    return res.json({
      success: true,
      message: 'อัปเดตข้อมูลผู้ใช้งานสำเร็จ',
      data: updatedRows[0],
    });
  } catch (err) {
    return next(err);
  }
}

async function deleteUser(req, res, next) {
  try {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ success: false, message: 'รหัสผู้ใช้ไม่ถูกต้อง' });
    }

    if (userId === req.user.userId) {
      return res.status(400).json({
        success: false,
        message: 'ไม่สามารถลบบัญชีที่กำลังเข้าสู่ระบบอยู่ได้',
      });
    }

    try {
      const [result] = await pool.execute('DELETE FROM users WHERE id = ?', [userId]);
      if (result.affectedRows === 0) {
        return res.status(404).json({ success: false, message: 'ไม่พบผู้ใช้งาน' });
      }
      return res.json({ success: true, message: 'ลบผู้ใช้งานสำเร็จ' });
    } catch (err) {
      if (err.code === 'ER_ROW_IS_REFERENCED_2') {
        return res.status(409).json({
          success: false,
          message: 'ไม่สามารถลบผู้ใช้งานที่มีประวัติการทำรายการสต็อกแล้วได้',
        });
      }
      throw err;
    }
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listUsers,
  createUser,
  updateUser,
  deleteUser,
};
