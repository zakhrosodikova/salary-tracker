'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createClient } = require('@libsql/client');

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    id            TEXT PRIMARY KEY,
    email         TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at    TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);
  CREATE TABLE IF NOT EXISTS transactions (
    id           TEXT PRIMARY KEY,
    user_id      TEXT REFERENCES users (id) ON DELETE CASCADE,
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
  INSERT OR IGNORE INTO transactions (id, user_id, type, amount_cents, category, date, note, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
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

function toUser(row) {
  return row ? { id: row.id, email: row.email, passwordHash: row.password_hash } : null;
}

function toInsertArgs(userId, item) {
  return [item.id, userId, item.type, item.amountCents, item.category, item.date, item.note, item.createdAt];
}

// Databases created before accounts existed have no transactions.user_id column
async function ensureUserIdColumn(client) {
  const { rows } = await client.execute('PRAGMA table_info(transactions)');

  if (!rows.some((column) => column.name === 'user_id')) {
    await client.execute('ALTER TABLE transactions ADD COLUMN user_id TEXT REFERENCES users (id) ON DELETE CASCADE');
  }

  await client.execute('CREATE INDEX IF NOT EXISTS idx_transactions_user_date ON transactions (user_id, date)');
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
  await ensureUserIdColumn(client);

  return {
    // ----- users and sessions -----

    // Returns false when the email is already taken.
    // The very first account adopts transactions created before accounts existed (user_id IS NULL).
    async createUser(user) {
      const { rows } = await client.execute('SELECT COUNT(*) AS total FROM users');
      const isFirst = Number(rows[0].total) === 0;

      const statements = [
        {
          sql: 'INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)',
          args: [user.id, user.email, user.passwordHash, user.createdAt],
        },
      ];

      if (isFirst) {
        statements.push({ sql: 'UPDATE transactions SET user_id = ? WHERE user_id IS NULL', args: [user.id] });
      }

      try {
        await client.batch(statements, 'write');
        return true;
      } catch (error) {
        if (/UNIQUE/i.test(String(error.message))) {
          return false;
        }
        throw error;
      }
    },

    async findUserByEmail(email) {
      const result = await client.execute({ sql: 'SELECT * FROM users WHERE email = ?', args: [email] });
      return toUser(result.rows[0]);
    },

    async createSession({ tokenHash, userId, expiresAt }) {
      await client.execute({
        sql: 'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
        args: [tokenHash, userId, expiresAt],
      });
    },

    // Returns the user owning a non-expired session, or null
    async findUserBySession(tokenHash, now) {
      const result = await client.execute({
        sql: `SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id
              WHERE sessions.token_hash = ? AND sessions.expires_at > ?`,
        args: [tokenHash, now],
      });
      return toUser(result.rows[0]);
    },

    async deleteSession(tokenHash) {
      await client.execute({ sql: 'DELETE FROM sessions WHERE token_hash = ?', args: [tokenHash] });
    },

    async deleteExpiredSessions(now) {
      await client.execute({ sql: 'DELETE FROM sessions WHERE expires_at <= ?', args: [now] });
    },

    // ----- transactions (always scoped to one user) -----

    // filters: { month, type, category, search } — all optional
    async list(userId, filters = {}) {
      const conditions = ['user_id = ?'];
      const args = [userId];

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

      const result = await client.execute({
        sql: `SELECT * FROM transactions WHERE ${conditions.join(' AND ')} ORDER BY date DESC, created_at DESC`,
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

    // Returns true when a new row was inserted (false for a duplicate id).
    // userId may be null only for legacy data adopted by the first account.
    async insert(userId, item) {
      const result = await client.execute({ sql: INSERT_SQL, args: toInsertArgs(userId, item) });
      return result.rowsAffected > 0;
    },

    // Inserts many rows (each batch is one atomic transaction), returns how many were new
    async insertMany(userId, items) {
      let inserted = 0;

      for (let start = 0; start < items.length; start += BATCH_SIZE) {
        const statements = items
          .slice(start, start + BATCH_SIZE)
          .map((item) => ({ sql: INSERT_SQL, args: toInsertArgs(userId, item) }));
        const results = await client.batch(statements, 'write');
        inserted += results.reduce((sum, result) => sum + result.rowsAffected, 0);
      }

      return inserted;
    },

    // Deletes only the user's own transaction
    async remove(userId, id) {
      const result = await client.execute({
        sql: 'DELETE FROM transactions WHERE id = ? AND user_id = ?',
        args: [id, userId],
      });
      return result.rowsAffected > 0;
    },

    close() {
      client.close();
    },
  };
}

module.exports = { createRepository };
