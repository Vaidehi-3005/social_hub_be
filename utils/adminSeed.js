const bcrypt = require('bcryptjs');

const BCRYPT_ROUNDS = 12;

/**
 * Seeds the initial admin account from .env ONLY when the Admin table is empty.
 * Never overwrites an existing admin record so Profile updates persist across restarts.
 */
async function ensureInitialAdmin(executor) {
  const [rows] = await executor.query('SELECT COUNT(*) AS count FROM `Admin`');
  const count = Number(rows[0]?.count || 0);
  if (count > 0) {
    return { seeded: false, reason: 'Admin account already exists.' };
  }

  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';

  if (!email || !password) {
    console.warn(
      '[Admin Seed] Admin table is empty, but ADMIN_EMAIL or ADMIN_PASSWORD is missing in .env.'
    );
    return { seeded: false, reason: 'Missing ADMIN_EMAIL or ADMIN_PASSWORD.' };
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  await executor.query(
    'INSERT INTO `Admin` (email, passwordHash, tokenVersion) VALUES (?, ?, 0)',
    [email, passwordHash]
  );

  console.log(`[Admin Seed] Initial admin account created for ${email}.`);
  return { seeded: true, email };
}

module.exports = {
  BCRYPT_ROUNDS,
  ensureInitialAdmin,
};
