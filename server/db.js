'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createClient } = require('@libsql/client');

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS transactions (
    id           TEXT PRIMARY KEY,
    type         TEXT NOT NULL CHECK (type IN ('income', 'expense')),
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    category     TEXT NOT NULL,
    date         TEXT NOT NULL,
    note         TEXT NOT NULL DEFAULT '',
    created_at   TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions (date);
`;

const INSERT_SQL = `
  INSERT OR IGNORE INTO transactions (id, type, amount_cents, category, date, note, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?)
`;

// Rows per batch: keeps a single request to Turso small
const BATCH_SIZE = 500;

// Money is stored as integer kopecks and converted at the API boundary
function toApi(row) {
  return {
    id: row.id,
    type: row.type,
    amount: Number(row.amount_cents) / 100,
    category: row.category,
    date: row.date,
    note: row.note,
    createdAt: row.created_at,
  };
}

function toInsertArgs(item) {
  return [item.id, item.type, item.amountCents, item.category, item.date, item.note, item.createdAt];
}

// config: { url, authToken }
//   url: "libsql://<db>-<org>.turso.io" (Turso) or "file:data/tracker.db" / ":memory:" (local)
async function createRepository({ url, authToken }) {
  if (url.startsWith('file:')) {
    const file = url.slice('file:'.length);
    if (file && file !== ':memory:') {
      fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    }
  }

  const client = createClient({ url, authToken });
  await client.executeMultiple(SCHEMA);

  return {
    // filters: { month, type, category, search } — all optional
    async list(filters = {}) {
      const conditions = [];
      const args = [];

      if (filters.month) {
        conditions.push('date LIKE ?');
        args.push(`${filters.month}%`);
      }
      if (filters.type) {
        conditions.push('type = ?');
        args.push(filters.type);
      }
      if (filters.category) {
        conditions.push('category = ?');
        args.push(filters.category);
      }

      const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const result = await client.execute({
        sql: `SELECT * FROM transactions ${where} ORDER BY date DESC, created_at DESC`,
        args,
      });
      let rows = result.rows.map(toApi);

      // SQLite LOWER() only handles ASCII, so Cyrillic search is done here
      if (filters.search) {
        const search = filters.search.toLowerCase();
        rows = rows.filter((item) => item.note.toLowerCase().includes(search));
      }

      return rows;
    },

    // Returns true when a new row was inserted (false for a duplicate id)
    async insert(item) {
      const result = await client.execute({ sql: INSERT_SQL, args: toInsertArgs(item) });
      return result.rowsAffected > 0;
    },

    // Inserts many rows (each batch is one atomic transaction), returns how many were new
    async insertMany(items) {
      let inserted = 0;

      for (let start = 0; start < items.length; start += BATCH_SIZE) {
        const statements = items
          .slice(start, start + BATCH_SIZE)
          .map((item) => ({ sql: INSERT_SQL, args: toInsertArgs(item) }));
        const results = await client.batch(statements, 'write');
        inserted += results.reduce((sum, result) => sum + result.rowsAffected, 0);
      }

      return inserted;
    },

    async remove(id) {
      const result = await client.execute({ sql: 'DELETE FROM transactions WHERE id = ?', args: [id] });
      return result.rowsAffected > 0;
    },

    close() {
      client.close();
    },
  };
}

module.exports = { createRepository };
