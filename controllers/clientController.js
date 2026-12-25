const bcrypt = require('bcryptjs');
const { pool } = require('../utils/db');
const { fromDbDate, isValidDateString, compareDates } = require('../utils/dateUtils');
const { parsePositiveInt, validateClientPayload } = require('../utils/validation');
const { BCRYPT_ROUNDS } = require('../utils/adminSeed');

function serializeEvent(row) {
  return {
    id: row.id,
    clientId: row.clientId,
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
  };
}

function serializeClient(row, counts = {}, events = null) {
  const result = {
    id: row.id,
    name: row.name,
    businessType: row.businessType,
    email: row.email || null,
    hasPortalLogin: Boolean(row.email && row.hasPassword),
    startDate: fromDbDate(row.startDate),
    endDate: fromDbDate(row.endDate),
    reelsTarget: Number(row.reelsTarget) || 0,
    postsTarget: Number(row.postsTarget) || 0,
    createdAt: row.createdAt,
    reelsPosted: Number(counts.reelsPosted) || 0,
    postsPosted: Number(counts.postsPosted) || 0,
    carouselsCount: Number(counts.carouselsCount) || 0,
    storiesCount: Number(counts.storiesCount) || 0,
    otherCount: Number(counts.otherCount) || 0,
    totalEvents: Number(counts.totalEvents) || 0,
    postedCount: Number(counts.postedCount) || 0,
    inProgressCount: Number(counts.inProgressCount) || 0,
    completedCount: Number(counts.completedCount) || 0,
    nextEvent: counts.nextEvent || null,
  };

  if (events !== null) {
    result.events = events.map(serializeEvent);
  }

  return result;
}

function computeCountsFromEvents(events = []) {
  let reelsPosted = 0;
  let postsPosted = 0;
  let carouselsCount = 0;
  let storiesCount = 0;
  let otherCount = 0;
  let postedCount = 0;
  let inProgressCount = 0;
  let completedCount = 0;
  let nextEvent = null;

  for (const ev of events) {
    if (ev.status === 'POSTED') postedCount += 1;
    else if (ev.status === 'IN_PROGRESS') inProgressCount += 1;
    else if (ev.status === 'COMPLETED') completedCount += 1;

    if (!nextEvent && ev.status !== 'POSTED') {
      nextEvent = {
        id: ev.id,
        date: fromDbDate(ev.date),
        type: ev.type,
        customName: ev.customName || null,
        title: ev.title,
        status: ev.status,
      };
    }

    if (ev.type === 'REEL' && ev.status === 'POSTED') {
      reelsPosted += 1;
    } else if (ev.type === 'POST' && ev.status === 'POSTED') {
      postsPosted += 1;
    } else if (ev.type === 'CAROUSEL') {
      carouselsCount += 1;
      if (ev.status === 'POSTED') postsPosted += 1;
    } else if (ev.type === 'STORY') {
      storiesCount += 1;
    } else if (ev.type === 'OTHER') {
      otherCount += 1;
    }
  }

  return {
    reelsPosted,
    postsPosted,
    carouselsCount,
    storiesCount,
    otherCount,
    totalEvents: events.length,
    postedCount,
    inProgressCount,
    completedCount,
    nextEvent,
  };
}

async function getClients(req, res, next) {
  try {
    const search =
      typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const params = [];
    let whereSql = '';
    if (search) {
      whereSql = 'WHERE name LIKE ?';
      params.push(`%${search}%`);
    }

    const [clientRows] = await pool.query(
      `
      SELECT
        id,
        name,
        businessType,
        email,
        (passwordHash IS NOT NULL AND passwordHash <> '') AS hasPassword,
        DATE_FORMAT(startDate, '%Y-%m-%d') AS startDate,
        DATE_FORMAT(endDate, '%Y-%m-%d') AS endDate,
        reelsTarget,
        postsTarget,
        createdAt
      FROM \`Client\`
      ${whereSql}
      ORDER BY createdAt DESC, id DESC
      `,
      params
    );

    if (clientRows.length === 0) {
      return res.json([]);
    }

    const clientIds = clientRows.map((c) => c.id);
    const [eventRows] = await pool.query(
      `
      SELECT
        id,
        clientId,
        DATE_FORMAT(date, '%Y-%m-%d') AS date,
        time,
        type,
        customName,
        title,
        status
      FROM \`Event\`
      WHERE clientId IN (?)
      ORDER BY date ASC, COALESCE(time, '99:99') ASC, id ASC
      `,
      [clientIds]
    );

    const eventsByClient = {};
    for (const ev of eventRows) {
      if (!eventsByClient[ev.clientId]) {
        eventsByClient[ev.clientId] = [];
      }
      eventsByClient[ev.clientId].push(ev);
    }

    const clients = clientRows.map((row) => {
      const counts = computeCountsFromEvents(eventsByClient[row.id] || []);
      return serializeClient(row, counts);
    });

    res.json(clients);
  } catch (err) {
    next(err);
  }
}

async function createClient(req, res, next) {
  try {
    const { valid, errors, data } = validateClientPayload(req.body);
    if (!valid) {
      return res.status(400).json({
        error: Object.values(errors)[0],
        errors,
      });
    }

    const passwordHash = data.password
      ? await bcrypt.hash(data.password, BCRYPT_ROUNDS)
      : null;

    const [result] = await pool.query(
      `
      INSERT INTO \`Client\` (name, businessType, email, passwordHash, tokenVersion, startDate, endDate, reelsTarget, postsTarget)
      VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?)
      `,
      [
        data.name,
        data.businessType,
        data.email,
        passwordHash,
        data.startDate,
        data.endDate,
        data.reelsTarget,
        data.postsTarget,
      ]
    );

    const [rows] = await pool.query(
      `
      SELECT
        id,
        name,
        businessType,
        email,
        (passwordHash IS NOT NULL AND passwordHash <> '') AS hasPassword,
        DATE_FORMAT(startDate, '%Y-%m-%d') AS startDate,
        DATE_FORMAT(endDate, '%Y-%m-%d') AS endDate,
        reelsTarget,
        postsTarget,
        createdAt
      FROM \`Client\`
      WHERE id = ?
      `,
      [result.insertId]
    );

    res.status(201).json(serializeClient(rows[0], {}));
  } catch (err) {
    if (err && err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        error: 'This client email is already used by another client.',
        errors: { email: 'This email is already in use.' },
      });
    }
    next(err);
  }
}

async function getClientById(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid client ID.' });
    }

    const [clientRows] = await pool.query(
      `
      SELECT
        id,
        name,
        businessType,
        email,
        (passwordHash IS NOT NULL AND passwordHash <> '') AS hasPassword,
        DATE_FORMAT(startDate, '%Y-%m-%d') AS startDate,
        DATE_FORMAT(endDate, '%Y-%m-%d') AS endDate,
        reelsTarget,
        postsTarget,
        createdAt
      FROM \`Client\`
      WHERE id = ?
      `,
      [id]
    );

    if (clientRows.length === 0) {
      return res.status(404).json({ error: 'Client not found.' });
    }

    const [eventRows] = await pool.query(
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
      [id]
    );

    const counts = computeCountsFromEvents(eventRows);
    res.json(serializeClient(clientRows[0], counts, eventRows));
  } catch (err) {
    next(err);
  }
}

async function updateClient(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid client ID.' });
    }

    const [existingRows] = await pool.query(
      'SELECT id, email, passwordHash, tokenVersion FROM `Client` WHERE id = ?',
      [id]
    );
    if (existingRows.length === 0) {
      return res.status(404).json({ error: 'Client not found.' });
    }
    const existingClient = existingRows[0];

    const { valid, errors, data } = validateClientPayload(req.body);
    if (!valid) {
      return res.status(400).json({
        error: Object.values(errors)[0],
        errors,
      });
    }

    const [outOfRangeEvents] = await pool.query(
      `
      SELECT id, DATE_FORMAT(date, '%Y-%m-%d') AS date, title
      FROM \`Event\`
      WHERE clientId = ? AND (date < ? OR date > ?)
      ORDER BY date ASC
      `,
      [id, data.startDate, data.endDate]
    );

    if (outOfRangeEvents.length > 0) {
      const sampleDates = [
        ...new Set(outOfRangeEvents.map((e) => e.date)),
      ].slice(0, 3);
      const suffix = outOfRangeEvents.length > 3 ? '...' : '';
      const message = `Cannot change date range: ${outOfRangeEvents.length} existing event${outOfRangeEvents.length === 1 ? '' : 's'} (${sampleDates.join(', ')}${suffix}) fall${outOfRangeEvents.length === 1 ? 's' : ''} outside ${data.startDate} to ${data.endDate}. Move or delete those events first.`;
      return res.status(400).json({
        error: message,
        errors: { dateRange: message },
        outOfRangeCount: outOfRangeEvents.length,
      });
    }

    const nextEmail =
      req.body.email !== undefined ? data.email : existingClient.email;
    const emailChanged = nextEmail !== existingClient.email;
    const passwordChanged = Boolean(data.password);
    // If admin removes client email, also clear passwordHash to disable portal access
    const nextPasswordHash = !nextEmail
      ? null
      : passwordChanged
        ? await bcrypt.hash(data.password, BCRYPT_ROUNDS)
        : existingClient.passwordHash;
    const nextTokenVersion =
      emailChanged || passwordChanged || !nextEmail
        ? (Number(existingClient.tokenVersion) || 0) + 1
        : Number(existingClient.tokenVersion) || 0;

    await pool.query(
      `
      UPDATE \`Client\`
      SET name = ?, businessType = ?, email = ?, passwordHash = ?, tokenVersion = ?, startDate = ?, endDate = ?, reelsTarget = ?, postsTarget = ?
      WHERE id = ?
      `,
      [
        data.name,
        data.businessType,
        nextEmail,
        nextPasswordHash,
        nextTokenVersion,
        data.startDate,
        data.endDate,
        data.reelsTarget,
        data.postsTarget,
        id,
      ]
    );

    const [clientRows] = await pool.query(
      `
      SELECT
        id,
        name,
        businessType,
        email,
        (passwordHash IS NOT NULL AND passwordHash <> '') AS hasPassword,
        DATE_FORMAT(startDate, '%Y-%m-%d') AS startDate,
        DATE_FORMAT(endDate, '%Y-%m-%d') AS endDate,
        reelsTarget,
        postsTarget,
        createdAt
      FROM \`Client\`
      WHERE id = ?
      `,
      [id]
    );

    const [eventRows] = await pool.query(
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
      [id]
    );

    const counts = computeCountsFromEvents(eventRows);
    res.json(serializeClient(clientRows[0], counts, eventRows));
  } catch (err) {
    if (err && err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        error: 'This client email is already used by another client.',
        errors: { email: 'This email is already in use.' },
      });
    }
    next(err);
  }
}

async function deleteClient(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid client ID.' });
    }

    const [result] = await pool.query('DELETE FROM `Client` WHERE id = ?', [id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Client not found.' });
    }

    res.json({ message: 'Client deleted successfully.', id });
  } catch (err) {
    next(err);
  }
}

async function renewClient(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid client ID.' });
    }

    const [existingRows] = await pool.query(
      `
      SELECT
        id,
        DATE_FORMAT(startDate, '%Y-%m-%d') AS startDate,
        DATE_FORMAT(endDate, '%Y-%m-%d') AS endDate,
        reelsTarget,
        postsTarget
      FROM \`Client\`
      WHERE id = ?
      `,
      [id]
    );

    if (existingRows.length === 0) {
      return res.status(404).json({ error: 'Client not found.' });
    }

    const existing = existingRows[0];
    const newEndDate =
      typeof req.body?.newEndDate === 'string' ? req.body.newEndDate.trim() : '';

    if (!newEndDate || !isValidDateString(newEndDate)) {
      return res.status(400).json({
        error: 'Please enter a valid new end date (YYYY-MM-DD).',
        errors: { newEndDate: 'Please enter a valid new end date.' },
      });
    }

    if (compareDates(newEndDate, existing.endDate) <= 0) {
      return res.status(400).json({
        error: `New end date must be after the current end date (${existing.endDate}).`,
        errors: {
          newEndDate: `Must be after ${existing.endDate}.`,
        },
      });
    }

    const addReelsRaw = req.body?.addReelsTarget;
    const addPostsRaw = req.body?.addPostsTarget;

    const addReels =
      addReelsRaw === undefined || addReelsRaw === null || addReelsRaw === ''
        ? 0
        : Number(addReelsRaw);
    const addPosts =
      addPostsRaw === undefined || addPostsRaw === null || addPostsRaw === ''
        ? 0
        : Number(addPostsRaw);

    if (!Number.isInteger(addReels) || addReels < 0) {
      return res.status(400).json({
        error: 'Additional reels target must be a whole number of 0 or more.',
        errors: { addReelsTarget: 'Must be a whole number of 0 or more.' },
      });
    }

    if (!Number.isInteger(addPosts) || addPosts < 0) {
      return res.status(400).json({
        error: 'Additional posts target must be a whole number of 0 or more.',
        errors: { addPostsTarget: 'Must be a whole number of 0 or more.' },
      });
    }

    const nextReelsTarget = (Number(existing.reelsTarget) || 0) + addReels;
    const nextPostsTarget = (Number(existing.postsTarget) || 0) + addPosts;

    await pool.query(
      `
      UPDATE \`Client\`
      SET endDate = ?, reelsTarget = ?, postsTarget = ?
      WHERE id = ?
      `,
      [newEndDate, nextReelsTarget, nextPostsTarget, id]
    );

    const [clientRows] = await pool.query(
      `
      SELECT
        id,
        name,
        businessType,
        DATE_FORMAT(startDate, '%Y-%m-%d') AS startDate,
        DATE_FORMAT(endDate, '%Y-%m-%d') AS endDate,
        reelsTarget,
        postsTarget,
        createdAt
      FROM \`Client\`
      WHERE id = ?
      `,
      [id]
    );

    const [eventRows] = await pool.query(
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
      [id]
    );

    const counts = computeCountsFromEvents(eventRows);
    res.json(serializeClient(clientRows[0], counts, eventRows));
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getClients,
  createClient,
  getClientById,
  updateClient,
  deleteClient,
  renewClient,
  serializeEvent,
};
