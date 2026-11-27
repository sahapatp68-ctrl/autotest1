// Vercel Serverless Function entrypoint for Express backend
let app = null;
let loadError = null;

try {
  app = require('../backend/src/app');
} catch (err) {
  loadError = err;
  console.error('[Vercel Init Error]', err);
}

module.exports = (req, res) => {
  if (loadError || !app) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        success: false,
        message: 'Serverless initialization failed',
        error: loadError ? loadError.message : 'Unknown error',
      })
    );
    return;
  }
  return app(req, res);
};
