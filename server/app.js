'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { getCategories } = require('./categories');
const { validateTransaction, isValidMonth } = require('./validation');
const {
  SESSION_COOKIE,
  SESSION_TTL_MS,
  hashPassword,
  verifyPassword,
  getDummyHash,
  hashToken,
  createSessionToken,
  parseCookies,
  buildSessionCookie,
  buildClearCookie,
  validateCredentials,
  createRateLimiter,
} = require('./auth');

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

function sendJson(res, status, payload, headers = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...headers,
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

function isSecureRequest(req) {
  return Boolean(req.socket.encrypted) || req.headers['x-forwarded-proto'] === 'https';
}

function getClientIp(req, trustProxy) {
  const forwarded = trustProxy ? String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() : '';
  return forwarded || req.socket.remoteAddress || 'unknown';
}

// Returns the logged-in user ({ id, email }) or null
async function authenticate(req, repository) {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];

  if (!token) {
    return null;
  }

  const user = await repository.findUserBySession(hashToken(token), new Date().toISOString());
  return user ? { id: user.id, email: user.email } : null;
}

async function startSession(req, res, repository, user, status) {
  const { token, tokenHash } = createSessionToken();
  await repository.createSession({
    tokenHash,
    userId: user.id,
    expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
  });
  repository.deleteExpiredSessions(new Date().toISOString()).catch((error) => console.error(error));

  sendJson(res, status, { user: { id: user.id, email: user.email } }, {
    'Set-Cookie': buildSessionCookie(token, { secure: isSecureRequest(req) }),
  });
}

async function handleAuth(req, res, pathname, repository, context) {
  const { limiter, trustProxy } = context;
  const ip = getClientIp(req, trustProxy);

  if (pathname === '/api/auth/me' && req.method === 'GET') {
    const user = await authenticate(req, repository);
    if (!user) {
      throw new HttpError(401, 'Требуется вход.');
    }
    return sendJson(res, 200, { user });
  }

  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (token) {
      await repository.deleteSession(hashToken(token));
    }
    res.writeHead(204, { 'Set-Cookie': buildClearCookie({ secure: isSecureRequest(req) }) });
    return res.end();
  }

  if (pathname === '/api/auth/register' && req.method === 'POST') {
    if (!limiter.hit(`ip:${ip}`)) {
      throw new HttpError(429, 'Слишком много попыток. Повторите позже.');
    }

    const { email, password, error } = validateCredentials(await readJsonBody(req));
    if (error) {
      throw new HttpError(400, error);
    }

    const user = { id: crypto.randomUUID(), email, passwordHash: await hashPassword(password), createdAt: new Date().toISOString() };
    if (!(await repository.createUser(user))) {
      throw new HttpError(409, 'Пользователь с таким email уже существует.');
    }

    return startSession(req, res, repository, user, 201);
  }

  if (pathname === '/api/auth/login' && req.method === 'POST') {
    const { email, password, error } = validateCredentials(await readJsonBody(req));
    // Wrong format can never be a valid account, but keep the answer generic
    if (error) {
      throw new HttpError(401, 'Неверный email или пароль.');
    }

    const emailKey = `email:${email}`;
    if (!limiter.hit(`ip:${ip}`) || !limiter.hit(emailKey)) {
      throw new HttpError(429, 'Слишком много попыток. Повторите позже.');
    }

    const user = await repository.findUserByEmail(email);
    const isValid = await verifyPassword(password, user ? user.passwordHash : await getDummyHash());
    if (!user || !isValid) {
      throw new HttpError(401, 'Неверный email или пароль.');
    }

    limiter.reset(emailKey);
    return startSession(req, res, repository, user, 200);
  }

  throw new HttpError(pathname.startsWith('/api/auth/') ? 405 : 404, 'Маршрут не найден.');
}

async function handleApi(req, res, url, repository, context) {
  const { pathname } = url;

  // Cross-site requests are never legitimate for this app (extra protection next to SameSite cookies)
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers.origin) {
    let originHost = null;
    try {
      originHost = new URL(req.headers.origin).host;
    } catch (error) {
      originHost = null;
    }
    if (originHost !== req.headers.host) {
      throw new HttpError(403, 'Запрос с чужого сайта отклонён.');
    }
  }

  if (pathname.startsWith('/api/auth/')) {
    return handleAuth(req, res, pathname, repository, context);
  }

  const user = await authenticate(req, repository);
  if (!user) {
    throw new HttpError(401, 'Требуется вход.');
  }

  const idMatch = pathname.match(/^\/api\/transactions\/([\w-]{1,64})$/);

  if (pathname === '/api/transactions' && req.method === 'GET') {
    return sendJson(res, 200, await repository.list(user.id, parseFilters(url.searchParams)));
  }

  if (pathname === '/api/transactions' && req.method === 'POST') {
    const { value, error } = validateTransaction(await readJsonBody(req));
    if (error) {
      throw new HttpError(400, error);
    }

    const row = toRow(value, crypto.randomUUID(), new Date().toISOString());
    await repository.insert(user.id, row);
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
      imported: await repository.insertMany(user.id, rows),
    });
  }

  if (idMatch && req.method === 'DELETE') {
    if (!(await repository.remove(user.id, idMatch[1]))) {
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
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
  });

  if (req.method === 'HEAD') {
    return res.end();
  }

  return fs.createReadStream(file).pipe(res);
}

// options: { rateLimit: { limit, windowMs }, trustProxy }
function createHandler(repository, options = {}) {
  const context = {
    limiter: createRateLimiter(options.rateLimit ?? { limit: 20, windowMs: 15 * 60 * 1000 }),
    trustProxy: Boolean(options.trustProxy),
  };

  return async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');

      if (url.pathname.startsWith('/api/')) {
        await handleApi(req, res, url, repository, context);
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
  };
}

// Long-running server (npm start, tests). On Vercel the handler is used directly, see api/index.js
function createApp(repository, options = {}) {
  return http.createServer(createHandler(repository, options));
}

module.exports = { createApp, createHandler };
