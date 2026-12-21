'use strict';

const path = require('node:path');

// Remote Turso database when TURSO_DATABASE_URL is set, otherwise a local SQLite file
function getDatabaseConfig(env = process.env) {
  const url = env.TURSO_DATABASE_URL?.trim();

  if (url) {
    const isLocal = url.startsWith('file:') || url === ':memory:';
    const authToken = env.TURSO_AUTH_TOKEN?.trim();

    if (!isLocal && !authToken) {
      throw new Error('TURSO_AUTH_TOKEN is required when TURSO_DATABASE_URL points to a Turso database.');
    }

    return { url, authToken: authToken || undefined, isRemote: !isLocal };
  }

  const file = env.DB_FILE || path.join(__dirname, '..', 'data', 'tracker.db');
  return { url: `file:${file}`, authToken: undefined, isRemote: false };
}

module.exports = { getDatabaseConfig };
