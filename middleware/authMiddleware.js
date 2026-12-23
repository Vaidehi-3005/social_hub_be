const jwt = require('jsonwebtoken');
const { pool } = require('../utils/db');

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.trim().length < 16) {
    throw new Error(
      'JWT_SECRET is missing or too short in backend .env configuration.'
    );
  }
  return secret.trim();
}

function getJwtExpiresIn() {
  return (process.env.JWT_EXPIRES_IN || '7d').trim();
}

function signAdminToken(admin) {
  return jwt.sign(
    {
      sub: admin.id,
      email: admin.email,
      tv: Number(admin.tokenVersion) || 0,
      role: 'ADMIN',
    },
    getJwtSecret(),
    { algorithm: 'HS256', expiresIn: getJwtExpiresIn() }
  );
}

async function requireAdmin(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const match = /^Bearer\s+(.+)$/i.exec(header.trim());
    if (!match) {
      return res.status(401).json({
        error: 'Admin authentication required.',
      });
    }

    const token = match[1].trim();
    let payload;
    try {
      payload = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
    } catch {
      return res.status(401).json({
        error: 'Invalid or expired admin session. Please sign in again.',
      });
    }

    const adminId = Number(payload?.sub);
    if (!Number.isInteger(adminId) || adminId <= 0 || payload?.role !== 'ADMIN') {
      return res.status(403).json({
        error: 'Admin access required.',
      });
    }

    const [rows] = await pool.query(
      'SELECT id, email, tokenVersion, createdAt, updatedAt FROM `Admin` WHERE id = ?',
      [adminId]
    );

    if (rows.length === 0) {
      return res.status(401).json({
        error: 'Admin account not found. Please sign in again.',
      });
    }

    const admin = rows[0];
    const dbTokenVersion = Number(admin.tokenVersion) || 0;
    const tokenVersion = Number(payload.tv);

    if (tokenVersion !== dbTokenVersion || payload.email !== admin.email) {
      return res.status(401).json({
        error: 'Session invalidated because credentials changed. Please sign in again.',
      });
    }

    req.admin = {
      id: admin.id,
      email: admin.email,
      tokenVersion: dbTokenVersion,
      createdAt: admin.createdAt,
      updatedAt: admin.updatedAt,
    };

    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getJwtSecret,
  signAdminToken,
  requireAdmin,
};
