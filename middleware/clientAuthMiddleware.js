const jwt = require('jsonwebtoken');
const { pool } = require('../utils/db');
const { getJwtSecret } = require('./authMiddleware');

function getJwtExpiresIn() {
  return (process.env.JWT_EXPIRES_IN || '7d').trim();
}

function signClientToken(client) {
  return jwt.sign(
    {
      sub: client.id,
      email: client.email,
      tv: Number(client.tokenVersion) || 0,
      role: 'CLIENT',
    },
    getJwtSecret(),
    { algorithm: 'HS256', expiresIn: getJwtExpiresIn() }
  );
}

async function requireClient(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const match = /^Bearer\s+(.+)$/i.exec(header.trim());
    if (!match) {
      return res.status(401).json({
        error: 'Please sign in with your client account.',
      });
    }

    const token = match[1].trim();
    let payload;
    try {
      payload = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
    } catch {
      return res.status(401).json({
        error: 'Your session has expired. Please sign in again.',
      });
    }

    const clientId = Number(payload?.sub);
    if (!Number.isInteger(clientId) || clientId <= 0 || payload?.role !== 'CLIENT') {
      return res.status(403).json({
        error: 'Client portal access required.',
      });
    }

    const [rows] = await pool.query(
      `
      SELECT
        id,
        name,
        businessType,
        email,
        (passwordHash IS NOT NULL AND passwordHash <> '') AS hasPassword,
        tokenVersion,
        DATE_FORMAT(startDate, '%Y-%m-%d') AS startDate,
        DATE_FORMAT(endDate, '%Y-%m-%d') AS endDate,
        reelsTarget,
        postsTarget,
        createdAt
      FROM \`Client\`
      WHERE id = ?
      `,
      [clientId]
    );

    if (rows.length === 0) {
      return res.status(401).json({
        error: 'Client account not found.',
      });
    }

    const client = rows[0];
    const dbTv = Number(client.tokenVersion) || 0;
    const tokenTv = Number(payload.tv);

    if (
      !client.email ||
      !client.hasPassword ||
      tokenTv !== dbTv ||
      payload.email !== client.email
    ) {
      return res.status(401).json({
        error: 'Credentials were updated or disabled. Please sign in again.',
      });
    }

    req.client = client;
    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  signClientToken,
  requireClient,
};
