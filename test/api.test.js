'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createClient } = require('@libsql/client');
const { createRepository } = require('../server/db');
const { createApp } = require('../server/app');

let server;
let baseUrl;

test.before(async () => {
  server = createApp(await createRepository({ url: 'file::memory:' }), {
    rateLimit: { limit: 1000, windowMs: 60000 },
  });
  await new Promise((resolve) => server.listen(0, resolve));
  baseUrl = `http://localhost:${server.address().port}`;
});

test.after(() => server.close());

// A tiny client that keeps the session cookie like a browser would
function createClientSession() {
  let cookie = '';

  return {
    async request(url, options = {}) {
      const headers = {};
      if (options.body !== undefined) headers['Content-Type'] = 'application/json';
      if (cookie) headers.Cookie = cookie;

      const response = await fetch(`${baseUrl}${url}`, {
        method: options.method ?? 'GET',
        headers: { ...headers, ...options.headers },
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      });

      const setCookie = response.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.startsWith('sid=;') ? '' : setCookie.split(';')[0];

      const text = await response.text();
      return { status: response.status, data: text ? JSON.parse(text) : null, headers: response.headers };
    },
  };
}

let counter = 0;
async function registerUser(prefix = 'user') {
  const session = createClientSession();
  counter += 1;
  const credentials = { email: `${prefix}${counter}@example.com`, password: 'correct-horse-battery' };
  const response = await session.request('/api/auth/register', { method: 'POST', body: credentials });
  assert.equal(response.status, 201);
  return { session, credentials };
}

const sample = {
  type: 'expense',
  amount: 120.5,
  category: 'Транспорт',
  date: '2026-12-10',
  note: 'Такси',
};

// ===== authentication =====

test('register sets an HttpOnly session cookie and /me returns the user', async () => {
  const session = createClientSession();
  const response = await session.request('/api/auth/register', {
    method: 'POST',
    body: { email: '  Mixed.Case@Example.com ', password: 'correct-horse-battery' },
  });

  assert.equal(response.status, 201);
  assert.equal(response.data.user.email, 'mixed.case@example.com');
  assert.equal('passwordHash' in response.data.user, false);
  assert.match(response.headers.get('set-cookie'), /HttpOnly/);
  assert.match(response.headers.get('set-cookie'), /SameSite=Lax/);

  const me = await session.request('/api/auth/me');
  assert.equal(me.status, 200);
  assert.equal(me.data.user.email, 'mixed.case@example.com');
});

test('register rejects bad input and duplicate emails', async () => {
  const session = createClientSession();
  const bad = [
    { email: 'not-an-email', password: 'correct-horse-battery' },
    { email: 'a@example.com', password: 'short' },
    { email: 'a@example.com', password: 'x'.repeat(129) },
    { email: 'a@example.com' },
  ];

  for (const body of bad) {
    const response = await session.request('/api/auth/register', { method: 'POST', body });
    assert.equal(response.status, 400, JSON.stringify(body));
  }

  const { credentials } = await registerUser();
  const duplicate = await session.request('/api/auth/register', {
    method: 'POST',
    body: { ...credentials, email: credentials.email.toUpperCase() },
  });
  assert.equal(duplicate.status, 409);
});

test('login works with correct password and fails with a generic error otherwise', async () => {
  const { credentials } = await registerUser();
  const session = createClientSession();

  const wrongPassword = await session.request('/api/auth/login', {
    method: 'POST',
    body: { ...credentials, password: 'wrong-password-123' },
  });
  const unknownUser = await session.request('/api/auth/login', {
    method: 'POST',
    body: { email: 'nobody@example.com', password: 'wrong-password-123' },
  });
  assert.equal(wrongPassword.status, 401);
  assert.equal(unknownUser.status, 401);
  assert.equal(wrongPassword.data.error, unknownUser.data.error);

  const ok = await session.request('/api/auth/login', { method: 'POST', body: credentials });
  assert.equal(ok.status, 200);
  assert.equal((await session.request('/api/auth/me')).status, 200);
});

test('logout invalidates the session, even for a copied cookie', async () => {
  const session = createClientSession();
  const registered = await session.request('/api/auth/register', {
    method: 'POST',
    body: { email: 'logout@example.com', password: 'correct-horse-battery' },
  });
  const copiedCookie = registered.headers.get('set-cookie').split(';')[0];
  assert.equal((await session.request('/api/transactions')).status, 200);

  assert.equal((await session.request('/api/auth/logout', { method: 'POST' })).status, 204);
  assert.equal((await session.request('/api/auth/me')).status, 401);
  assert.equal((await session.request('/api/transactions')).status, 401);

  const replay = await fetch(`${baseUrl}/api/transactions`, { headers: { Cookie: copiedCookie } });
  assert.equal(replay.status, 401);
});

test('login is rate limited', async () => {
  const limited = createApp(await createRepository({ url: 'file::memory:' }), {
    rateLimit: { limit: 3, windowMs: 60000 },
  });
  await new Promise((resolve) => limited.listen(0, resolve));

  const statuses = [];
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await fetch(`http://localhost:${limited.address().port}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'x@example.com', password: 'wrong-password-123' }),
    });
    statuses.push(response.status);
  }
  limited.close();

  assert.deepEqual(statuses.slice(0, 2), [401, 401]);
  assert.equal(statuses.at(-1), 429);
});

test('cross-site requests are rejected', async () => {
  const { session } = await registerUser();
  const response = await session.request('/api/transactions', {
    method: 'POST',
    body: sample,
    headers: { Origin: 'https://evil.example.com' },
  });
  assert.equal(response.status, 403);
});

// ===== access control =====

test('transactions API requires login', async () => {
  const anonymous = createClientSession();
  assert.equal((await anonymous.request('/api/transactions')).status, 401);
  assert.equal((await anonymous.request('/api/transactions', { method: 'POST', body: sample })).status, 401);
  assert.equal((await anonymous.request('/api/transactions/some-id', { method: 'DELETE' })).status, 401);
  assert.equal((await anonymous.request('/api/categories')).status, 401);
});

test('users only see and delete their own transactions', async () => {
  const alice = (await registerUser('alice')).session;
  const bob = (await registerUser('bob')).session;

  const created = await alice.request('/api/transactions', { method: 'POST', body: sample });
  assert.equal(created.status, 201);

  assert.equal((await alice.request('/api/transactions')).data.length, 1);
  assert.deepEqual((await bob.request('/api/transactions')).data, []);

  // Bob cannot delete Alice's transaction, even knowing its id
  assert.equal((await bob.request(`/api/transactions/${created.data.id}`, { method: 'DELETE' })).status, 404);
  assert.equal((await alice.request('/api/transactions')).data.length, 1);

  assert.equal((await alice.request(`/api/transactions/${created.data.id}`, { method: 'DELETE' })).status, 204);
});

test('importing legacy data goes to the current user only', async () => {
  const carol = (await registerUser('carol')).session;
  const dave = (await registerUser('dave')).session;
  const items = [{ ...sample, id: 'legacy-shared-id', createdAt: '2025-01-01T00:00:00.000Z' }];

  const first = await carol.request('/api/transactions/import', { method: 'POST', body: { transactions: items } });
  assert.equal(first.data.imported, 1);
  assert.equal((await dave.request('/api/transactions')).data.length, 0);
});

// ===== transactions =====

test('POST creates a transaction and GET returns it', async () => {
  const { session } = await registerUser();
  const created = await session.request('/api/transactions', { method: 'POST', body: sample });
  assert.equal(created.status, 201);
  assert.equal(created.data.amount, 120.5);

  const list = await session.request('/api/transactions');
  assert.ok(list.data.some((item) => item.id === created.data.id));
});

test('POST rejects invalid input', async () => {
  const { session } = await registerUser();
  const bad = [
    { ...sample, amount: -1 },
    { ...sample, amount: '5' },
    { ...sample, type: 'other' },
    { ...sample, category: 'Зарплата' },
    { ...sample, date: '2026-02-31' },
    { ...sample, note: 'x'.repeat(101) },
  ];

  for (const body of bad) {
    const response = await session.request('/api/transactions', { method: 'POST', body });
    assert.equal(response.status, 400, JSON.stringify(body));
  }
});

test('amounts keep kopeck precision', async () => {
  const { session } = await registerUser();
  const created = await session.request('/api/transactions', {
    method: 'POST',
    body: { ...sample, amount: 0.1 + 0.2 },
  });
  assert.equal(created.data.amount, 0.3);
});

test('GET filters by month, type, category and Cyrillic search; newest first', async () => {
  const { session } = await registerUser();
  await session.request('/api/transactions', { method: 'POST', body: sample });
  await session.request('/api/transactions', {
    method: 'POST',
    body: { type: 'income', amount: 1000, category: 'Зарплата', date: '2026-11-05', note: 'Аванс' },
  });

  const november = await session.request('/api/transactions?month=2026-11');
  assert.equal(november.data.length, 1);

  const income = await session.request('/api/transactions?type=income');
  assert.ok(income.data.every((item) => item.type === 'income'));

  const byCategory = await session.request(`/api/transactions?category=${encodeURIComponent('Зарплата')}`);
  assert.equal(byCategory.data.length, 1);

  const search = await session.request(`/api/transactions?search=${encodeURIComponent('ТАКСИ')}`);
  assert.equal(search.data.length, 1);

  assert.equal((await session.request('/api/transactions?month=oops')).status, 400);

  const all = (await session.request('/api/transactions')).data.map((item) => item.date);
  assert.deepEqual(all, [...all].sort().reverse());
});

test('DELETE removes a transaction, second delete is 404', async () => {
  const { session } = await registerUser();
  const created = await session.request('/api/transactions', { method: 'POST', body: sample });

  assert.equal((await session.request(`/api/transactions/${created.data.id}`, { method: 'DELETE' })).status, 204);
  assert.equal((await session.request(`/api/transactions/${created.data.id}`, { method: 'DELETE' })).status, 404);
});

// ===== static files =====

test('serves static files and never files outside public/', async () => {
  const index = await fetch(`${baseUrl}/`);
  assert.equal(index.status, 200);
  assert.match(index.headers.get('content-type'), /text\/html/);

  assert.equal((await fetch(`${baseUrl}/server/db.js`)).status, 404);
  assert.equal((await fetch(`${baseUrl}/..%2Fserver%2Fdb.js`)).status, 404);
  assert.equal((await fetch(`${baseUrl}/api/unknown`)).status, 401);
});

// ===== legacy data migration =====

test('the first account adopts transactions created before accounts existed', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tracker-')), 'legacy.db');
  const url = `file:${file.replace(/\\/g, '/')}`;

  // Old schema: no users table and no user_id column
  const legacy = createClient({ url });
  await legacy.executeMultiple(`
    CREATE TABLE transactions (
      id TEXT PRIMARY KEY, type TEXT NOT NULL, amount_cents INTEGER NOT NULL,
      category TEXT NOT NULL, date TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
    );
    INSERT INTO transactions VALUES ('old-1', 'income', 100000, 'Зарплата', '2026-12-05', '', '2026-12-05T08:00:00.000Z');
  `);
  legacy.close();

  const repository = await createRepository({ url });
  const app = createApp(repository, { rateLimit: { limit: 100, windowMs: 60000 } });
  await new Promise((resolve) => app.listen(0, resolve));
  const base = `http://localhost:${app.address().port}`;

  const register = async (email) =>
    fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'correct-horse-battery' }),
    });

  const first = await register('first@example.com');
  const firstCookie = first.headers.get('set-cookie').split(';')[0];
  const second = await register('second@example.com');
  const secondCookie = second.headers.get('set-cookie').split(';')[0];

  const list = async (cookie) => (await fetch(`${base}/api/transactions`, { headers: { Cookie: cookie } })).json();
  assert.equal((await list(firstCookie)).length, 1);
  assert.equal((await list(secondCookie)).length, 0);

  app.close();
  repository.close();
});

test('database config: local file by default, Turso needs a token', () => {
  const { getDatabaseConfig } = require('../server/config');

  const local = getDatabaseConfig({});
  assert.equal(local.isRemote, false);
  assert.match(local.url, /^file:.*tracker\.db$/);

  const remote = getDatabaseConfig({ TURSO_DATABASE_URL: 'libsql://db-org.turso.io', TURSO_AUTH_TOKEN: 'token' });
  assert.deepEqual(remote, { url: 'libsql://db-org.turso.io', authToken: 'token', isRemote: true });

  assert.throws(() => getDatabaseConfig({ TURSO_DATABASE_URL: 'libsql://db-org.turso.io' }), /TURSO_AUTH_TOKEN/);
});
