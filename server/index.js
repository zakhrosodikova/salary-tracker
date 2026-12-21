'use strict';

const { getDatabaseConfig } = require('./config');
const { createRepository } = require('./db');
const { createApp } = require('./app');

const PORT = Number(process.env.PORT) || 3000;

async function main() {
  const config = getDatabaseConfig();
  const repository = await createRepository(config);
  const server = createApp(repository, { trustProxy: process.env.TRUST_PROXY === 'true' });

  server.listen(PORT, () => {
    console.log(`Finance tracker: http://localhost:${PORT}`);
    console.log(`Database: ${config.isRemote ? `Turso (${config.url})` : config.url}`);
  });

  function shutdown() {
    server.close(() => {
      repository.close();
      process.exit(0);
    });
  }

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error) => {
  console.error('Failed to start:', error.message);
  process.exit(1);
});
