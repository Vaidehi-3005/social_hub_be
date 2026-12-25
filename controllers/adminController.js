const bcrypt = require('bcryptjs');
const { pool } = require('../utils/db');
const { fromDbDate } = require('../utils/dateUtils');
const { parsePositiveInt } = require('../utils/validation');
const { BCRYPT_ROUNDS } = require('../utils/adminSeed');
const { signAdminToken } = require('../middleware/authMiddleware');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DUMMY_HASH = bcrypt.hashSync('dummy-timing-guard-value', 12);

// Lightweight in-memory login throttle per IP (max 10 failed attempts / 15 min)
const failedAttempts = new Map();
const MAX_FAILED = 10;
const MAX_MAP_SIZE = 2000;
const WINDOW_MS = 15 * 60 * 1000;

function checkThrottle(ip) {
  const now = Date.now();
  const entry = failedAttempts.get(ip);
  if (!entry) return { blocked: false };
  if (now - entry.firstAt > WINDOW_MS) {
    failedAttempts.delete(ip);
    return { blocked: false };
  }
  if (entry.count >= MAX_FAILED) {
    const minutesLeft = Math.max(
      1,
      Math.ceil((WINDOW_MS - (now - entry.firstAt)) / 60000)
    );
    return { blocked: true, minutesLeft };
  }
  return { blocked: false };
}

function recordFailure(ip) {
  const now = Date.now();
  if (failedAttempts.size >= MAX_MAP_SIZE) {
    for (const [k, v] of failedAttempts) {
      if (now - v.firstAt > WINDOW_MS) failedAttempts.delete(k);
    }
    if (failedAttempts.size >= MAX_MAP_SIZE) {
      const oldestKey = failedAttempts.keys().next().value;
      if (oldestKey !== undefined) failedAttempts.delete(oldestKey);
    }
  }
  const entry = failedAttempts.get(ip);
  if (!entry || now - entry.firstAt > WINDOW_MS) {
    failedAttempts.set(ip, { count: 1, firstAt: now });
  } else {
    entry.count += 1;
  }
}

function clearFailures(ip) {
  failedAttempts.delete(ip);
}

function serializeAdmin(row) {
  return {
    id: row.id,
    email: row.email,
    updatedAt: row.updatedAt,
  };
}

async function loginAdmin(req, res, next) {
  try {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const throttle = checkThrottle(ip);
    if (throttle.blocked) {
      return res.status(429).json({
        error: `Too many failed login attempts. Try again in ${throttle.minutesLeft} minute(s).`,
      });
    }

    const email =
      typeof req.body?.email === 'string'
        ? req.body.email.trim().toLowerCase()
        : '';
    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      return res.status(400).json({
        error: 'Email and password are required.',
      });
    }

    const [rows] = await pool.query(
      'SELECT id, email, passwordHash, tokenVersion, updatedAt FROM `Admin` WHERE email = ?',
      [email]
    );

    if (rows.length === 0) {
      await bcrypt.compare(password, DUMMY_HASH);
      recordFailure(ip);
      return res.status(401).json({
        error: 'Invalid email or password.',
      });
    }

    const admin = rows[0];
    const match = await bcrypt.compare(password, admin.passwordHash);
    if (!match) {
      recordFailure(ip);
      return res.status(401).json({
        error: 'Invalid email or password.',
      });
    }

    clearFailures(ip);
    const token = signAdminToken(admin);

    return res.json({
      token,
      admin: serializeAdmin(admin),
    });
  } catch (err) {
    return next(err);
  }
}

async function getAdminMe(req, res) {
  return res.json({
    admin: serializeAdmin(req.admin),
  });
}

async function updateAdminProfile(req, res, next) {
  try {
    const currentPassword =
      typeof req.body?.currentPassword === 'string'
        ? req.body.currentPassword
        : '';
    const rawEmail =
      typeof req.body?.email === 'string'
        ? req.body.email.trim().toLowerCase()
        : undefined;
    const newPassword =
      typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (!currentPassword) {
      return res.status(400).json({
        error: 'Current password is required to update profile.',
        errors: { currentPassword: 'Current password is required.' },
      });
    }

    const [rows] = await pool.query(
      'SELECT id, email, passwordHash, tokenVersion, updatedAt FROM `Admin` WHERE id = ?',
      [req.admin.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Admin account not found.' });
    }

    const admin = rows[0];
    const passwordMatches = await bcrypt.compare(
      currentPassword,
      admin.passwordHash
    );
    if (!passwordMatches) {
      return res.status(400).json({
        error: 'Current password is incorrect.',
        errors: { currentPassword: 'Current password is incorrect.' },
      });
    }

    const errors = {};
    const nextEmail = rawEmail !== undefined && rawEmail !== '' ? rawEmail : admin.email;

    if (!EMAIL_RE.test(nextEmail)) {
      errors.email = 'Please enter a valid email address.';
    }

    if (newPassword && newPassword.length < 6) {
      errors.newPassword = 'New password must be at least 6 characters.';
    }

    if (Object.keys(errors).length > 0) {
      return res.status(400).json({
        error: Object.values(errors)[0],
        errors,
      });
    }

    const emailChanged = nextEmail !== admin.email;
    const passwordChanged = Boolean(newPassword);

    if (!emailChanged && !passwordChanged) {
      return res.status(400).json({
        error: 'No changes detected. Enter a new email or new password.',
      });
    }

    const nextHash = passwordChanged
      ? await bcrypt.hash(newPassword, BCRYPT_ROUNDS)
      : admin.passwordHash;
    const nextTokenVersion = (Number(admin.tokenVersion) || 0) + 1;

    await pool.query(
      `
      UPDATE \`Admin\`
      SET email = ?, passwordHash = ?, tokenVersion = ?
      WHERE id = ?
      `,
      [nextEmail, nextHash, nextTokenVersion, admin.id]
    );

    const [updatedRows] = await pool.query(
      'SELECT id, email, tokenVersion, updatedAt FROM `Admin` WHERE id = ?',
      [admin.id]
    );

    const updatedAdmin = updatedRows[0];
    const newToken = signAdminToken(updatedAdmin);

    return res.json({
      token: newToken,
      admin: serializeAdmin(updatedAdmin),
      message: 'Profile updated. A new secure session token has been issued.',
    });
  } catch (err) {
    if (err && err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        error: 'This email is already in use.',
        errors: { email: 'This email is already in use.' },
      });
    }
    return next(err);
  }
}

async function getAllAdminEvents(req, res, next) {
  try {
    const whereClauses = [];
    const params = [];

    const month = typeof req.query.month === 'string' ? req.query.month.trim() : '';
    if (month) {
      if (!/^\d{4}-\d{2}$/.test(month)) {
        return res.status(400).json({ error: 'month must be in YYYY-MM format.' });
      }
      const [yearStr, monthStr] = month.split('-');
      const year = Number(yearStr);
      const monthIndex = Number(monthStr) - 1;
      if (monthIndex < 0 || monthIndex > 11) {
        return res.status(400).json({ error: 'Invalid month value.' });
      }
      const lastDay = new Date(year, monthIndex + 1, 0).getDate();
      const startDate = `${yearStr}-${monthStr}-01`;
      const endDate = `${yearStr}-${monthStr}-${String(lastDay).padStart(2, '0')}`;
      whereClauses.push('e.date >= ? AND e.date <= ?');
      params.push(startDate, endDate);
    }

    if (req.query.clientId !== undefined && req.query.clientId !== '') {
      const clientId = parsePositiveInt(req.query.clientId);
      if (!clientId) {
        return res.status(400).json({ error: 'Invalid clientId filter.' });
      }
      whereClauses.push('e.clientId = ?');
      params.push(clientId);
    }

    const whereSql = whereClauses.length ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const [rows] = await pool.query(
      `
      SELECT
        e.id,
        e.clientId,
        c.name AS clientName,
        c.businessType AS clientBusinessType,
        DATE_FORMAT(c.startDate, '%Y-%m-%d') AS clientStartDate,
        DATE_FORMAT(c.endDate, '%Y-%m-%d') AS clientEndDate,
        DATE_FORMAT(e.date, '%Y-%m-%d') AS date,
        e.time,
        e.type,
        e.customName,
        e.title,
        e.concept,
        e.notes,
        e.link,
        e.status,
        e.createdAt,
        e.updatedAt
      FROM \`Event\` e
      INNER JOIN \`Client\` c ON c.id = e.clientId
      ${whereSql}
      ORDER BY e.date ASC, COALESCE(e.time, '99:99') ASC, e.id ASC
      `,
      params
    );

    const serialized = rows.map((row) => ({
      id: row.id,
      clientId: row.clientId,
      clientName: row.clientName,
      clientBusinessType: row.clientBusinessType,
      clientStartDate: fromDbDate(row.clientStartDate),
      clientEndDate: fromDbDate(row.clientEndDate),
      date: fromDbDate(row.date),
      time: row.time || null,
      type: row.type,
      customName: row.customName,
      title: row.title,
      concept: row.concept || null,
      notes: row.notes,
      link: row.link,
      status: row.status,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }));

    return res.json(serialized);
  } catch (err) {
    return next(err);
  }
}

async function getAllAdminCampaigns(req, res, next) {
  try {
    const whereClauses = [];
    const params = [];

    if (req.query.clientId !== undefined && req.query.clientId !== '') {
      const clientId = parsePositiveInt(req.query.clientId);
      if (!clientId) {
        return res.status(400).json({ error: 'Invalid clientId filter.' });
      }
      whereClauses.push('cp.clientId = ?');
      params.push(clientId);
    }

    const whereSql = whereClauses.length ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const [rows] = await pool.query(
      `
      SELECT
        cp.id,
        cp.clientId,
        c.name AS clientName,
        cp.title,
        cp.budget,
        cp.objective,
        cp.cta,
        cp.duration,
        DATE_FORMAT(cp.startDate, '%Y-%m-%d') AS startDate,
        DATE_FORMAT(cp.endDate, '%Y-%m-%d') AS endDate,
        cp.platform,
        cp.status,
        cp.notes,
        cp.link,
        cp.createdAt,
        cp.updatedAt
      FROM \`Campaign\` cp
      INNER JOIN \`Client\` c ON c.id = cp.clientId
      ${whereSql}
      ORDER BY cp.startDate ASC, cp.id ASC
      `,
      params
    );

    const serialized = rows.map((row) => ({
      id: row.id,
      clientId: row.clientId,
      clientName: row.clientName,
      title: row.title,
      budget: row.budget || null,
      objective: row.objective || null,
      cta: row.cta || null,
      duration: row.duration || null,
      startDate: row.startDate ? fromDbDate(row.startDate) : null,
      endDate: row.endDate ? fromDbDate(row.endDate) : null,
      platform: row.platform || null,
      status: row.status,
      notes: row.notes || null,
      link: row.link || null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }));

    return res.json(serialized);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  loginAdmin,
  getAdminMe,
  updateAdminProfile,
  getAllAdminEvents,
  getAllAdminCampaigns,
};
