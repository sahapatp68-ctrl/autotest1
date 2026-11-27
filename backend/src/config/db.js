const fs = require('fs');
const mysql = require('mysql2/promise');

/**
 * Build SSL configuration for mysql2 (required by TiDB Cloud Serverless/Dedicated).
 * Auto-enables TLSv1.2+ when DB_SSL=true or when DB_HOST points to *.tidbcloud.com.
 */
function getDbSslConfig() {
  const host = (process.env.DB_HOST || '').toLowerCase();
  const sslEnv = (process.env.DB_SSL || '').toLowerCase();
  const useSsl =
    sslEnv === 'true' ||
    sslEnv === '1' ||
    (sslEnv !== 'false' && host.endsWith('.tidbcloud.com'));

  if (!useSsl) {
    return undefined;
  }

  const ssl = {
    minVersion: 'TLSv1.2',
    rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false',
  };

  if (process.env.DB_SSL_CA) {
    ssl.ca = fs.readFileSync(process.env.DB_SSL_CA, 'utf8');
  }

  return ssl;
}

function getDbConnectionOptions() {
  const ssl = getDbSslConfig();
  return {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || process.env.DB_USERNAME || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || process.env.DB_DATABASE || 'smart_autoparts_db',
    decimalNumbers: true,
    timezone: '+07:00',
    ...(ssl ? { ssl } : {}),
  };
}

const pool = mysql.createPool({
  ...getDbConnectionOptions(),
  waitForConnections: true,
  connectionLimit: Number(process.env.DB_CONNECTION_LIMIT || 10),
  queueLimit: 0,
});

async function testConnection() {
  const conn = await pool.getConnection();
  try {
    await conn.ping();
  } finally {
    conn.release();
  }
}

module.exports = {
  pool,
  testConnection,
  getDbSslConfig,
  getDbConnectionOptions,
};
