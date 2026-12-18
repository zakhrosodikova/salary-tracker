'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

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

// Money is stored as integer kopecks and converted at the API boundary
function toApi(row) {
  return {
    id: row.id,
    type: row.type,
    amount: row.amount_cents / 100,
    category: row.category,
    date: row.date,
    note: row.note,
    createdAt: row.created_at,
  };
}

function createRepository(file) {
  if (file !== ':memory:') {
    fs.mkdirSync(path.dirname(file), { recursive: true });
  }

  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);

  const insertStatement = db.prepare(
    `INSERT OR IGNORE INTO transactions (id, type, amount_cents, category, date, note, created_at)
     VALUES (:id, :type, :amountCents, :category, :date, :note, :createdAt)`,
  );
  const deleteStatement = db.prepare('DELETE FROM transactions WHERE id = ?');

  return {
    // filters: { month, type, category, search } — all optional
    list(filters = {}) {
      const conditions = [];
      const params = [];

      if (filters.month) {
        conditions.push('date LIKE ?');
        params.push(`${filters.month}%`);
      }
      if (filters.type) {
        conditions.push('type = ?');
        params.push(filters.type);
      }
      if (filters.category) {
        conditions.push('category = ?');
        params.push(filters.category);
      }

      const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      let rows = db
        .prepare(`SELECT * FROM transactions ${where} ORDER BY date DESC, created_at DESC`)
        .all(...params)
        .map(toApi);

      // SQLite LOWER() only handles ASCII, so Cyrillic search is done here
      if (filters.search) {
        const search = filters.search.toLowerCase();
        rows = rows.filter((item) => item.note.toLowerCase().includes(search));
      }

      return rows;
    },

    // Returns true when a new row was inserted (false for a duplicate id)
    insert(transaction) {
      return insertStatement.run(transaction).changes > 0;
    },

    // Inserts many rows atomically, returns how many were new
    insertMany(transactions) {
      db.exec('BEGIN');
      try {
        const inserted = transactions.filter((item) => insertStatement.run(item).changes > 0).length;
        db.exec('COMMIT');
        return inserted;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },

    remove(id) {
      return deleteStatement.run(id).changes > 0;
    },

    close() {
      db.close();
    },
  };
}

module.exports = { createRepository, toApi };
