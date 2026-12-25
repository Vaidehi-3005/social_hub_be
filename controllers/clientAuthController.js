const bcrypt = require('bcryptjs');
const { pool } = require('../utils/db');
const { fromDbDate } = require('../utils/dateUtils');
const { BCRYPT_ROUNDS } = require('../utils/adminSeed');
const { signClientToken } = require('../middleware/clientAuthMiddleware');
const { serializeEvent } = require('./clientController');

const DUMMY_HASH = bcrypt.hashSync('dummy-timing-guard-value', 12);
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

function serializeCampaign(row) {
  return {
    id: row.id,
    clientId: row.clientId,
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
  };
}

async function loginClient(req, res, next) {
  try {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const throttle = checkThrottle(ip);
    if (throttle.blocked) {
      return res.status(429).json({
        error: `Too many failed attempts. Please try again in ${throttle.minutesLeft} minute(s).`,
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
      `
      SELECT id, name, businessType, email, passwordHash, tokenVersion
      FROM \`Client\`
      WHERE email = ?
      `,
      [email]
    );

    if (rows.length === 0 || !rows[0].passwordHash) {
      await bcrypt.compare(password, DUMMY_HASH);
      recordFailure(ip);
      return res.status(401).json({
        error: 'Invalid email or password.',
      });
    }

    const client = rows[0];
    const match = await bcrypt.compare(password, client.passwordHash);
    if (!match) {
      recordFailure(ip);
      return res.status(401).json({
        error: 'Invalid email or password.',
      });
    }

    clearFailures(ip);
    const token = signClientToken(client);

    return res.json({
      token,
      client: {
        id: client.id,
        name: client.name,
        businessType: client.businessType,
        email: client.email,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function getClientPortal(req, res, next) {
  try {
    const client = req.client;

    const [[eventRows], [campaignRows]] = await Promise.all([
      pool.query(
        `
        SELECT
          id,
          clientId,
          DATE_FORMAT(date, '%Y-%m-%d') AS date,
          time,
          type,
          customName,
          title,
          concept,
          notes,
          link,
          status,
          createdAt,
          updatedAt
        FROM \`Event\`
        WHERE clientId = ?
        ORDER BY date ASC, COALESCE(time, '99:99') ASC, id ASC
        `,
        [client.id]
      ),
      pool.query(
        `
        SELECT
          id,
          clientId,
          title,
          budget,
          objective,
          cta,
          duration,
          DATE_FORMAT(startDate, '%Y-%m-%d') AS startDate,
          DATE_FORMAT(endDate, '%Y-%m-%d') AS endDate,
          platform,
          status,
          notes,
          link,
          createdAt,
          updatedAt
        FROM \`Campaign\`
        WHERE clientId = ?
        ORDER BY createdAt DESC, id DESC
        `,
        [client.id]
      ),
    ]);

    return res.json({
      client: {
        id: client.id,
        name: client.name,
        businessType: client.businessType,
        email: client.email,
        startDate: fromDbDate(client.startDate),
        endDate: fromDbDate(client.endDate),
        reelsTarget: Number(client.reelsTarget) || 0,
        postsTarget: Number(client.postsTarget) || 0,
        createdAt: client.createdAt,
      },
      events: eventRows.map(serializeEvent),
      campaigns: campaignRows.map(serializeCampaign),
    });
  } catch (err) {
    return next(err);
  }
}

async function updateClientPassword(req, res, next) {
  try {
    const currentPassword =
      typeof req.body?.currentPassword === 'string'
        ? req.body.currentPassword
        : '';
    const newPassword =
      typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (!currentPassword) {
      return res.status(400).json({
        error: 'Current password is required.',
        errors: { currentPassword: 'Current password is required.' },
      });
    }

    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({
        error: 'New password must be at least 6 characters.',
        errors: { newPassword: 'Must be at least 6 characters.' },
      });
    }

    const [rows] = await pool.query(
      'SELECT id, email, passwordHash, tokenVersion FROM `Client` WHERE id = ?',
      [req.client.id]
    );

    if (rows.length === 0 || !rows[0].passwordHash) {
      return res.status(404).json({ error: 'Client account not found.' });
    }

    const client = rows[0];
    const match = await bcrypt.compare(currentPassword, client.passwordHash);
    if (!match) {
      return res.status(400).json({
        error: 'Current password is incorrect.',
        errors: { currentPassword: 'Current password is incorrect.' },
      });
    }

    const nextHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    const nextTokenVersion = (Number(client.tokenVersion) || 0) + 1;

    await pool.query(
      'UPDATE `Client` SET passwordHash = ?, tokenVersion = ? WHERE id = ?',
      [nextHash, nextTokenVersion, client.id]
    );

    const newToken = signClientToken({
      id: client.id,
      email: client.email,
      tokenVersion: nextTokenVersion,
    });

    return res.json({
      token: newToken,
      message: 'Password updated successfully.',
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  loginClient,
  getClientPortal,
  updateClientPassword,
};
