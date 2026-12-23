const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

function buildSslConfig(host, params) {
  const caPath = process.env.DB_SSL_CA_PATH
    ? path.resolve(__dirname, '..', process.env.DB_SSL_CA_PATH)
    : null;

  const sslMode = (params?.get('ssl-mode') || params?.get('sslmode') || '').toUpperCase();
  const sslAccept = (params?.get('sslaccept') || '').toLowerCase();
  const envSsl = (process.env.DB_SSL || '').toLowerCase();
  const isAiven = typeof host === 'string' && host.includes('aivencloud.com');

  const needsSsl =
    isAiven ||
    envSsl === 'true' ||
    envSsl === 'required' ||
    sslMode === 'REQUIRED' ||
    sslMode === 'VERIFY_CA' ||
    sslMode === 'VERIFY_IDENTITY' ||
    sslAccept === 'strict' ||
    sslAccept === 'accept_invalid_certs' ||
    Boolean(caPath);

  if (!needsSsl) {
    return undefined;
  }

  if (caPath && fs.existsSync(caPath)) {
    return {
      ca: fs.readFileSync(caPath, 'utf8'),
      rejectUnauthorized: true,
    };
  }

  const rejectUnauthorized =
    sslAccept === 'accept_invalid_certs'
      ? false
      : process.env.DB_SSL_REJECT_UNAUTHORIZED === 'true';

  return {
    rejectUnauthorized,
  };
}

function getDbConfig() {
  const rawUrl = process.env.DATABASE_URL;

  if (rawUrl && rawUrl.trim() !== '') {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname;
    const port = parsed.port ? Number(parsed.port) : 3306;
    const user = decodeURIComponent(parsed.username);
    const password = decodeURIComponent(parsed.password);
    const database = parsed.pathname.replace(/^\//, '');
    const ssl = buildSslConfig(host, parsed.searchParams);

    return {
      host,
      port,
      user,
      password,
      database,
      ssl,
    };
  }

  const host = process.env.DB_HOST || 'localhost';
  const port = Number(process.env.DB_PORT) || 3306;
  const user = process.env.DB_USER || 'root';
  const password = process.env.DB_PASSWORD || '';
  const database = process.env.DB_NAME || 'ams_social_hub';
  const ssl = buildSslConfig(host, null);

  return {
    host,
    port,
    user,
    password,
    database,
    ssl,
  };
}

const config = getDbConfig();

const pool = mysql.createPool({
  ...config,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  dateStrings: ['DATE'], // Keep MySQL DATE columns strictly as 'YYYY-MM-DD' strings
  timezone: 'Z',
});

module.exports = {
  pool,
  getDbConfig,
};
