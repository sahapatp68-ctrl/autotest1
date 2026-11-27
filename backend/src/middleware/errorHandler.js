function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    message: `ไม่พบเส้นทาง API: ${req.method} ${req.originalUrl}`,
  });
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  // Handle MySQL duplicate key error cleanly
  if (err && err.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({
      success: false,
      message: 'ข้อมูลซ้ำกับที่มีอยู่แล้วในระบบ (Duplicate entry)',
      detail: err.sqlMessage,
    });
  }

  const statusCode = err.statusCode || 500;
  const message = err.message || 'เกิดข้อผิดพลาดภายในเซิร์ฟเวอร์';

  if (process.env.NODE_ENV !== 'test') {
    console.error('[Error]', statusCode, message, err.stack || '');
  }

  return res.status(statusCode).json({
    success: false,
    message,
  });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
