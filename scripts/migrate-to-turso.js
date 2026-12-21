'use strict';

// Copies transactions from the local SQLite file into the database configured in .env
// (TURSO_DATABASE_URL / TURSO_AUTH_TOKEN). Safe to run several times: duplicates are skipped.
//
// Usage: npm run migrate:turso [-- path/to/local.db]

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { getDatabaseConfig } = require('../server/config');
const { createRepository } = require('../server/db');

async function main() {
  const source = path.resolve(process.argv[2] || path.join(__dirname, '..', 'data', 'tracker.db'));
  const target = getDatabaseConfig();

  if (!target.isRemote) {
    throw new Error('Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in .env first (target is not a Turso database).');
  }

  if (!fs.existsSync(source)) {
    throw new Error(`Local database not found: ${source}`);
  }

  const local = new DatabaseSync(source, { readOnly: true });
  const rows = local.prepare('SELECT * FROM transactions').all();
  local.close();

  const items = rows.map((row) => ({
    id: row.id,
    type: row.type,
    amountCents: row.amount_cents,
    category: row.category,
    date: row.date,
    note: row.note,
    createdAt: row.created_at,
  }));

  const repository = await createRepository(target);
  const inserted = await repository.insertMany(null, items); // no owner yet: the first registered account adopts them
  repository.close();

  console.log(`Source: ${source}`);
  console.log(`Found ${items.length} transactions, imported ${inserted} new (${items.length - inserted} already existed).`);
}

main().catch((error) => {
  console.error('Migration failed:', error.message);
  process.exit(1);
});
