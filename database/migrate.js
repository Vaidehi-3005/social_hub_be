require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const { getDbConfig } = require('../utils/db');
const { ensureInitialAdmin } = require('../utils/adminSeed');

async function ensureClientAuthColumns(connection, dbName) {
  const [cols] = await connection.query(
    `
    SELECT COLUMN_NAME
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'Client'
    `,
    [dbName]
  );
  const existing = new Set(cols.map((c) => c.COLUMN_NAME));

  if (!existing.has('email')) {
    await connection.query(
      'ALTER TABLE `Client` ADD COLUMN `email` VARCHAR(191) NULL AFTER `businessType`'
    );
    await connection.query(
      'ALTER TABLE `Client` ADD UNIQUE KEY `Client_email_key` (`email`)'
    );
    console.log('Added Client.email column (unique).');
  }
  if (!existing.has('passwordHash')) {
    await connection.query(
      'ALTER TABLE `Client` ADD COLUMN `passwordHash` VARCHAR(255) NULL AFTER `email`'
    );
    console.log('Added Client.passwordHash column.');
  }
  if (!existing.has('tokenVersion')) {
    await connection.query(
      'ALTER TABLE `Client` ADD COLUMN `tokenVersion` INT NOT NULL DEFAULT 0 AFTER `passwordHash`'
    );
    console.log('Added Client.tokenVersion column.');
  }
}

async function ensureEventConceptColumn(connection, dbName) {
  const [cols] = await connection.query(
    `
    SELECT COLUMN_NAME
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'Event'
    `,
    [dbName]
  );
  const existing = new Set(cols.map((c) => c.COLUMN_NAME));

  if (!existing.has('concept')) {
    await connection.query(
      'ALTER TABLE `Event` ADD COLUMN `concept` TEXT NULL AFTER `title`'
    );
    console.log('Added Event.concept column.');
  }
}

async function runMigration() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  const config = getDbConfig();

  console.log(`Connecting to MySQL database "${config.database}" at ${config.host}:${config.port}...`);

  const connection = await mysql.createConnection({
    ...config,
    multipleStatements: true,
  });

  try {
    await connection.query(sql);
    await ensureClientAuthColumns(connection, config.database);
    await ensureEventConceptColumn(connection, config.database);
    console.log('Migration complete: Client, Event, Campaign, and Admin tables are ready.');
    await ensureInitialAdmin(connection);
  } finally {
    await connection.end();
  }
}

runMigration().catch((err) => {
  console.error('Migration failed:', err.message);
  process.exit(1);
});
