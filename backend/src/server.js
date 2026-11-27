require('dotenv').config();

const app = require('./app');
const { testConnection } = require('./config/db');

const PORT = Number(process.env.PORT || 4000);

async function startServer() {
  try {
    if (!process.env.JWT_SECRET) {
      console.error('[FATAL] Missing JWT_SECRET in .env file. Copy .env.example to .env first.');
      process.exit(1);
    }

    await testConnection();
    console.log('[DB] Connected to MySQL database successfully.');

    app.listen(PORT, () => {
      console.log('==============================================================');
      console.log(` Smart Inventory & ROP Alert System running on port ${PORT}`);
      console.log(` Web App : http://localhost:${PORT}/login.html`);
      console.log(` API Base: http://localhost:${PORT}/api`);
      console.log('==============================================================');
    });
  } catch (err) {
    console.error('[FATAL] Unable to start server:', err.message);
    process.exit(1);
  }
}

startServer();
