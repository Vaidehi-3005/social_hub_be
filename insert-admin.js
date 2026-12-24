require('dotenv').config();
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const { getDbConfig } = require('./utils/db');

// Database configuration (loaded from .env via utils/db, including Aiven SSL support)
const dbConfig = getDbConfig();

// Admin credentials
// Change values directly here, OR pass them via CLI:
// Example: node insert-admin.js admin@example.com YourPassword@123
const args = process.argv.slice(2);

const adminData = {
  email: (args[0] || 'admin@gmail.com').trim().toLowerCase(),
  plainPassword: args[1] || 'admin123',
};

async function run() {
  if (!adminData.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminData.email)) {
    throw new Error('Please provide a valid email address.');
  }
  if (!adminData.plainPassword || adminData.plainPassword.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  console.log(
    `\nConnecting to MySQL database "${dbConfig.database}" on ${dbConfig.host}:${dbConfig.port}...`
  );
  const connection = await mysql.createConnection(dbConfig);

  try {
    const hashedPassword = await bcrypt.hash(adminData.plainPassword, 12);

    // Upsert query for this project's `Admin` table:
    // Inserts a new admin or updates passwordHash & increments tokenVersion if email already exists
    const upsertQuery = `
      INSERT INTO \`Admin\` (email, passwordHash, tokenVersion)
      VALUES (?, ?, 0)
      ON DUPLICATE KEY UPDATE
        passwordHash = VALUES(passwordHash),
        tokenVersion = tokenVersion + 1
    `;

    const [result] = await connection.execute(upsertQuery, [
      adminData.email,
      hashedPassword,
    ]);

    if (result.affectedRows === 1) {
      console.log(` Admin inserted successfully! (ID: ${result.insertId})`);
    } else {
      console.log(
        `Existing admin record updated with new password! (tokenVersion incremented)`
      );
    }
    console.log(` Login Email   : ${adminData.email}`);
    console.log(`Plain Password: ${adminData.plainPassword}\n`);
  } finally {
    await connection.end();
  }
}

run().catch((err) => {
  console.error('\n Error inserting admin:', err.message);
  process.exit(1);
});
