'use strict';

const path = require('node:path');
const { createRepository } = require('./db');
const { createApp } = require('./app');

const PORT = Number(process.env.PORT) || 3000;
const DB_FILE = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'tracker.db');

const repository = createRepository(DB_FILE);
const server = createApp(repository);

server.listen(PORT, () => {
  console.log(`Finance tracker: http://localhost:${PORT}`);
  console.log(`Database: ${DB_FILE}`);
});

function shutdown() {
  server.close(() => {
    repository.close();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
