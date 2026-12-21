'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { getCategories } = require('./categories');
const { validateTransaction, isValidMonth } = require('./validation');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const MAX_BODY_BYTES = 1024 * 1024;
const MAX_IMPORT_ITEMS = 10000;

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;

    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new HttpError(413, 'Слишком большой запрос.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null'));
      } catch (error) {
        reject(new HttpError(400, 'Некорректный JSON.'));
      }
    });
    req.on('error', reject);
  });
}

function toRow(value, id, createdAt) {
  return { id, createdAt, ...value };
}

function toResponse(row) {
  return {
    id: row.id,
    type: row.type,
    amount: row.amountCents / 100,
    category: row.category,
    date: row.date,
    note: row.note,
    createdAt: row.createdAt,
  };
}

function parseFilters(searchParams) {
  const filters = {};
  const month = searchParams.get('month');
  const type = searchParams.get('type');
  const category = searchParams.get('category');
  const search = searchParams.get('search');

  if (month && month !== 'all') {
    if (!isValidMonth(month)) {
      throw new HttpError(400, 'month должен быть в формате YYYY-MM или all.');
    }
    filters.month = month;
  }

  if (type && type !== 'all') {
    if (type !== 'income' && type !== 'expense') {
      throw new HttpError(400, 'type должен быть income, expense или all.');
    }
    filters.type = type;
  }

  if (category && category !== 'all') {
    filters.category = category;
  }

  if (search && search.trim()) {
    filters.search = search.trim();
  }

  return filters;
}

async function handleApi(req, res, url, repository) {
  const { pathname } = url;
  const idMatch = pathname.match(/^\/api\/transactions\/([\w-]{1,64})$/);

  if (pathname === '/api/transactions' && req.method === 'GET') {
    return sendJson(res, 200, await repository.list(parseFilters(url.searchParams)));
  }

  if (pathname === '/api/transactions' && req.method === 'POST') {
    const { value, error } = validateTransaction(await readJsonBody(req));
    if (error) {
      throw new HttpError(400, error);
    }

    const row = toRow(value, crypto.randomUUID(), new Date().toISOString());
    await repository.insert(row);
    return sendJson(res, 201, toResponse(row));
  }

  // One-time import of data that used to live in the browser's localStorage
  if (pathname === '/api/transactions/import' && req.method === 'POST') {
    const body = await readJsonBody(req);
    if (!Array.isArray(body?.transactions) || body.transactions.length > MAX_IMPORT_ITEMS) {
      throw new HttpError(400, `Ожидался массив transactions (не более ${MAX_IMPORT_ITEMS}).`);
    }

    const rows = [];
    for (const item of body.transactions) {
      const { value } = validateTransaction(item);
      if (value) {
        const id = typeof item.id === 'string' && /^[\w-]{1,64}$/.test(item.id) ? item.id : crypto.randomUUID();
        const createdAt = typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString();
        rows.push(toRow(value, id, createdAt));
      }
    }

    return sendJson(res, 200, {
      received: body.transactions.length,
      valid: rows.length,
      imported: await repository.insertMany(rows),
    });
  }

  if (idMatch && req.method === 'DELETE') {
    if (!(await repository.remove(idMatch[1]))) {
      throw new HttpError(404, 'Операция не найдена.');
    }
    res.writeHead(204);
    return res.end();
  }

  if (pathname === '/api/categories' && req.method === 'GET') {
    return sendJson(res, 200, { income: getCategories('income'), expense: getCategories('expense') });
  }

  if (pathname === '/api/transactions' || pathname === '/api/transactions/import' || idMatch) {
    throw new HttpError(405, 'Метод не поддерживается.');
  }

  throw new HttpError(404, 'Маршрут не найден.');
}

function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    throw new HttpError(405, 'Метод не поддерживается.');
  }

  const requested = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
  const file = path.join(PUBLIC_DIR, path.normalize(requested));

  // Never serve anything outside public/ (path traversal)
  if (!file.startsWith(PUBLIC_DIR + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    throw new HttpError(404, 'Не найдено.');
  }

  res.writeHead(200, {
    'Content-Type': CONTENT_TYPES[path.extname(file)] ?? 'application/octet-stream',
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  });

  if (req.method === 'HEAD') {
    return res.end();
  }

  return fs.createReadStream(file).pipe(res);
}

function createApp(repository) {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');

      if (url.pathname.startsWith('/api/')) {
        await handleApi(req, res, url, repository);
      } else {
        serveStatic(req, res, url);
      }
    } catch (error) {
      if (res.headersSent) {
        res.destroy();
        return;
      }

      if (error instanceof HttpError) {
        sendJson(res, error.status, { error: error.message });
        return;
      }

      console.error(error);
      sendJson(res, 500, { error: 'Внутренняя ошибка сервера.' });
    }
  });
}

module.exports = { createApp };
