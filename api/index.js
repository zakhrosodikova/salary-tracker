'use strict';

// Vercel serverless entry: every /api/* request is handled by the same code as `npm start`.
// Static files from public/ are served by Vercel's CDN, not by this function.

const { getDatabaseConfig } = require('../server/config');
const { createRepository } = require('../server/db');
const { createHandler } = require('../server/app');

let handlerPromise = null;

// The database connection and handler are created once per warm function instance
function getHandler() {
  handlerPromise ??= createRepository(getDatabaseConfig())
    // Vercel always sits behind a proxy, so the client IP comes from X-Forwarded-For
    .then((repository) => createHandler(repository, { trustProxy: true }))
    .catch((error) => {
      handlerPromise = null; // retry on the next request
      throw error;
    });

  return handlerPromise;
}

module.exports = async (req, res) => {
  try {
    const handler = await getHandler();
    await handler(req, res);
  } catch (error) {
    console.error('Startup failure:', error.message);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Сервер не настроен. Проверьте переменные окружения.' }));
  }
};
