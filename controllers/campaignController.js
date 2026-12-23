const { pool } = require('../utils/db');
const { fromDbDate } = require('../utils/dateUtils');
const {
  parsePositiveInt,
  validateCampaignPayload,
} = require('../utils/validation');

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

async function getCampaignsByClient(req, res, next) {
  try {
    const clientId = parsePositiveInt(req.params.id);
    if (!clientId) {
      return res.status(400).json({ error: 'Invalid client ID.' });
    }

    const [clientRows] = await pool.query(
      'SELECT id FROM `Client` WHERE id = ?',
      [clientId]
    );
    if (clientRows.length === 0) {
      return res.status(404).json({ error: 'Client not found.' });
    }

    const [rows] = await pool.query(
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
      [clientId]
    );

    res.json(rows.map(serializeCampaign));
  } catch (err) {
    next(err);
  }
}

async function createCampaign(req, res, next) {
  try {
    const clientId = parsePositiveInt(req.params.id);
    if (!clientId) {
      return res.status(400).json({ error: 'Invalid client ID.' });
    }

    const [clientRows] = await pool.query(
      'SELECT id FROM `Client` WHERE id = ?',
      [clientId]
    );
    if (clientRows.length === 0) {
      return res.status(404).json({ error: 'Client not found.' });
    }

    const { valid, errors, data } = validateCampaignPayload(req.body);
    if (!valid) {
      return res.status(400).json({
        error: Object.values(errors)[0],
        errors,
      });
    }

    const [result] = await pool.query(
      `
      INSERT INTO \`Campaign\` (clientId, title, budget, objective, cta, duration, startDate, endDate, platform, status, notes, link)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        clientId,
        data.title,
        data.budget,
        data.objective,
        data.cta,
        data.duration,
        data.startDate,
        data.endDate,
        data.platform,
        data.status,
        data.notes,
        data.link,
      ]
    );

    const [rows] = await pool.query(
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
      WHERE id = ?
      `,
      [result.insertId]
    );

    res.status(201).json(serializeCampaign(rows[0]));
  } catch (err) {
    next(err);
  }
}

async function updateCampaign(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid campaign ID.' });
    }

    const [existingRows] = await pool.query(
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
        link
      FROM \`Campaign\`
      WHERE id = ?
      `,
      [id]
    );

    if (existingRows.length === 0) {
      return res.status(404).json({ error: 'Campaign not found.' });
    }

    const { valid, errors, data } = validateCampaignPayload(
      req.body,
      existingRows[0]
    );
    if (!valid) {
      return res.status(400).json({
        error: Object.values(errors)[0],
        errors,
      });
    }

    await pool.query(
      `
      UPDATE \`Campaign\`
      SET title = ?, budget = ?, objective = ?, cta = ?, duration = ?, startDate = ?, endDate = ?, platform = ?, status = ?, notes = ?, link = ?
      WHERE id = ?
      `,
      [
        data.title,
        data.budget,
        data.objective,
        data.cta,
        data.duration,
        data.startDate,
        data.endDate,
        data.platform,
        data.status,
        data.notes,
        data.link,
        id,
      ]
    );

    const [rows] = await pool.query(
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
      WHERE id = ?
      `,
      [id]
    );

    res.json(serializeCampaign(rows[0]));
  } catch (err) {
    next(err);
  }
}

async function deleteCampaign(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid campaign ID.' });
    }

    const [result] = await pool.query('DELETE FROM `Campaign` WHERE id = ?', [
      id,
    ]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Campaign not found.' });
    }

    res.json({ message: 'Campaign deleted successfully.', id });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getCampaignsByClient,
  createCampaign,
  updateCampaign,
  deleteCampaign,
};
