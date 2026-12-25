const { pool } = require('../utils/db');
const { parsePositiveInt, validateEventPayload } = require('../utils/validation');
const { serializeEvent } = require('./clientController');

async function createEvent(req, res, next) {
  try {
    const clientId = parsePositiveInt(req.params.id);
    if (!clientId) {
      return res.status(400).json({ error: 'Invalid client ID.' });
    }

    const [clientRows] = await pool.query(
      `
      SELECT
        id,
        DATE_FORMAT(startDate, '%Y-%m-%d') AS startDate,
        DATE_FORMAT(endDate, '%Y-%m-%d') AS endDate
      FROM \`Client\`
      WHERE id = ?
      `,
      [clientId]
    );

    if (clientRows.length === 0) {
      return res.status(404).json({ error: 'Client not found.' });
    }

    const clientRange = {
      startDate: clientRows[0].startDate,
      endDate: clientRows[0].endDate,
    };

    const { valid, errors, data } = validateEventPayload(req.body, clientRange);
    if (!valid) {
      return res.status(400).json({
        error: Object.values(errors)[0],
        errors,
      });
    }

    const [result] = await pool.query(
      `
      INSERT INTO \`Event\` (clientId, date, time, type, customName, title, concept, notes, link, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        clientId,
        data.date,
        data.time,
        data.type,
        data.customName,
        data.title,
        data.concept,
        data.notes,
        data.link,
        data.status,
      ]
    );

    const [rows] = await pool.query(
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
      WHERE id = ?
      `,
      [result.insertId]
    );

    res.status(201).json(serializeEvent(rows[0]));
  } catch (err) {
    next(err);
  }
}

async function updateEvent(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid event ID.' });
    }

    const [existingRows] = await pool.query(
      `
      SELECT
        e.id,
        e.clientId,
        DATE_FORMAT(e.date, '%Y-%m-%d') AS date,
        e.time,
        e.type,
        e.customName,
        e.title,
        e.concept,
        e.notes,
        e.link,
        e.status,
        DATE_FORMAT(c.startDate, '%Y-%m-%d') AS clientStartDate,
        DATE_FORMAT(c.endDate, '%Y-%m-%d') AS clientEndDate
      FROM \`Event\` e
      INNER JOIN \`Client\` c ON c.id = e.clientId
      WHERE e.id = ?
      `,
      [id]
    );

    if (existingRows.length === 0) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    const existing = existingRows[0];
    const clientRange = {
      startDate: existing.clientStartDate,
      endDate: existing.clientEndDate,
    };

    const existingNormalized = {
      date: existing.date,
      time: existing.time,
      type: existing.type,
      customName: existing.customName,
      title: existing.title,
      concept: existing.concept,
      notes: existing.notes,
      link: existing.link,
      status: existing.status,
    };

    const { valid, errors, data } = validateEventPayload(
      req.body,
      clientRange,
      existingNormalized
    );
    if (!valid) {
      return res.status(400).json({
        error: Object.values(errors)[0],
        errors,
      });
    }

    await pool.query(
      `
      UPDATE \`Event\`
      SET date = ?, time = ?, type = ?, customName = ?, title = ?, concept = ?, notes = ?, link = ?, status = ?
      WHERE id = ?
      `,
      [
        data.date,
        data.time,
        data.type,
        data.customName,
        data.title,
        data.concept,
        data.notes,
        data.link,
        data.status,
        id,
      ]
    );

    const [rows] = await pool.query(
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
      WHERE id = ?
      `,
      [id]
    );

    res.json(serializeEvent(rows[0]));
  } catch (err) {
    next(err);
  }
}

async function deleteEvent(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid event ID.' });
    }

    const [result] = await pool.query('DELETE FROM `Event` WHERE id = ?', [id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    res.json({ message: 'Event deleted successfully.', id });
  } catch (err) {
    next(err);
  }
}

async function bulkCreateEvents(req, res, next) {
  let connection;
  try {
    const clientId = parsePositiveInt(req.params.id);
    if (!clientId) {
      return res.status(400).json({ error: 'Invalid client ID.' });
    }

    const items = req.body?.events;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'No events provided to import.' });
    }

    if (items.length > 500) {
      return res.status(400).json({
        error: 'You can import up to 500 events at a time.',
      });
    }

    const [clientRows] = await pool.query(
      `
      SELECT
        id,
        DATE_FORMAT(startDate, '%Y-%m-%d') AS startDate,
        DATE_FORMAT(endDate, '%Y-%m-%d') AS endDate
      FROM \`Client\`
      WHERE id = ?
      `,
      [clientId]
    );

    if (clientRows.length === 0) {
      return res.status(404).json({ error: 'Client not found.' });
    }

    const clientRange = {
      startDate: clientRows[0].startDate,
      endDate: clientRows[0].endDate,
    };

    const validItems = [];
    const rowErrors = [];

    items.forEach((rawItem, idx) => {
      const rowNum =
        typeof rawItem?.rowNumber === 'number' ? rawItem.rowNumber : idx + 2;
      const { valid, errors, data } = validateEventPayload(
        rawItem,
        clientRange,
        null,
        { requireConcept: true }
      );
      if (!valid) {
        rowErrors.push({
          rowNumber: rowNum,
          errors,
          message: Object.values(errors)[0],
        });
      } else {
        validItems.push(data);
      }
    });

    if (rowErrors.length > 0) {
      const first = rowErrors[0];
      return res.status(400).json({
        error: `Row ${first.rowNumber}: ${first.message}`,
        rowErrors,
      });
    }

    connection = await pool.getConnection();
    await connection.beginTransaction();

    const insertedIds = [];
    for (const data of validItems) {
      const [result] = await connection.query(
        `
        INSERT INTO \`Event\` (clientId, date, time, type, customName, title, concept, notes, link, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        [
          clientId,
          data.date,
          data.time,
          data.type,
          data.customName,
          data.title,
          data.concept,
          data.notes,
          data.link,
          data.status,
        ]
      );
      insertedIds.push(result.insertId);
    }

    const [createdRows] = await connection.query(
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
      WHERE id IN (?)
      ORDER BY date ASC, COALESCE(time, '99:99') ASC, id ASC
      `,
      [insertedIds]
    );

    await connection.commit();

    return res.status(201).json({
      insertedCount: createdRows.length,
      events: createdRows.map(serializeEvent),
    });
  } catch (err) {
    if (connection) {
      try {
        await connection.rollback();
      } catch {
        // ignore rollback error
      }
    }
    return next(err);
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

module.exports = {
  createEvent,
  bulkCreateEvents,
  updateEvent,
  deleteEvent,
};
