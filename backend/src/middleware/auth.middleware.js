const jwt = require('jsonwebtoken');

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET is not configured in environment variables.');
  }
  return secret;
}

/**
 * Sign JWT containing { userId, role } (plus username & full_name for convenience).
 * @param {{ id: number, role: string, username?: string, full_name?: string }} user
 * @returns {string}
 */
function signToken(user) {
  const userId = user.userId ?? user.id;
  return jwt.sign(
    {
      userId,
      role: user.role,
      username: user.username,
      full_name: user.full_name,
    },
    getJwtSecret(),
    { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }
  );
}

/**
 * Express middleware: Verify Bearer JWT token and attach req.user = { userId, id, role, ... }
 */
function authenticateJWT(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      message: 'กรุณาเข้าสู่ระบบก่อนใช้งาน (Missing Bearer token)',
    });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Token ไม่ถูกต้อง',
    });
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret());
    const userId = decoded.userId ?? decoded.id;
    req.user = {
      userId,
      id: userId,
      role: decoded.role,
      username: decoded.username,
      full_name: decoded.full_name,
    };
    return next();
  } catch (err) {
    return res.status(401).json({
      success: false,
      message: err.name === 'TokenExpiredError'
        ? 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่'
        : 'Token ไม่ถูกต้องหรือหมดอายุ',
    });
  }
}

module.exports = {
  signToken,
  authenticateJWT,
};
