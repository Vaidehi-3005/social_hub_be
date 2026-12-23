require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { pool } = require('./utils/db');
const clientRoutes = require('./routes/clientRoutes');
const eventRoutes = require('./routes/eventRoutes');
const campaignRoutes = require('./routes/campaignRoutes');
const adminRoutes = require('./routes/adminRoutes');
const clientAuthRoutes = require('./routes/clientAuthRoutes');
const { ensureInitialAdmin } = require('./utils/adminSeed');

const app = express();
const PORT = Number(process.env.PORT) || 5000;

app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} is not allowed by CORS.`));
    },
  })
);
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected' });
  } catch (err) {
    console.error('[Health Check DB Error]', err.message);
    res.status(503).json({
      status: 'error',
      database: 'disconnected',
      message: 'Unable to connect to MySQL database. Check .env database settings.',
    });
  }
});

const noStore = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
};

app.use('/api/admin', noStore, adminRoutes);
app.use('/api/client-auth', noStore, clientAuthRoutes);
app.use('/api/clients', noStore, clientRoutes);
app.use('/api/events', noStore, eventRoutes);
app.use('/api/campaigns', noStore, campaignRoutes);

app.use((_req, res) => {
  res.status(404).json({ error: 'API route not found.' });
});

app.use((err, _req, res, _next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON payload.' });
  }

  if (err && err.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({ error: 'A record with these details already exists.' });
  }

  if (err && err.code === 'ER_NO_SUCH_TABLE') {
    return res.status(500).json({
      error: 'Database tables are missing. Run `npm run db:migrate` inside AMS_social_hub_be first.',
    });
  }

  console.error('[Server Error]', err);
  return res.status(500).json({
    error:
      process.env.NODE_ENV === 'production'
        ? 'An unexpected server error occurred.'
        : err.message || 'Internal server error.',
  });
});

const server = app.listen(PORT, () => {
  console.log(`AMS Social Hub API running on http://localhost:${PORT}`);
  ensureInitialAdmin(pool).catch((err) => {
    console.warn('[Admin Seed Warning]', err.message);
  });
});

async function shutdown() {
  console.log('Shutting down server...');
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
