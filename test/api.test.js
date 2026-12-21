'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createRepository } = require('../server/db');
const { createApp } = require('../server/app');

let server;
let baseUrl;

test.before(async () => {
  server = createApp(await createRepository({ url: 'file::memory:' }));
  await new Promise((resolve) => server.listen(0, resolve));
  baseUrl = `http://localhost:${server.address().port}`;
});

test.after(() => server.close());

async function request(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  return { status: response.status, data: text ? JSON.parse(text) : null };
}

const sample = {
  type: 'expense',
  amount: 120.5,
  category: 'Транспорт',
  date: '2026-12-10',
  note: 'Такси',
};

test('POST creates a transaction and GET returns it', async () => {
  const created = await request('/api/transactions', { method: 'POST', body: sample });
  assert.equal(created.status, 201);
  assert.equal(created.data.amount, 120.5);
  assert.equal(typeof created.data.id, 'string');

  const list = await request('/api/transactions');
  assert.ok(list.data.some((item) => item.id === created.data.id));
});

test('POST rejects invalid input', async () => {
  const bad = [
    { ...sample, amount: -1 },
    { ...sample, amount: '5' },
    { ...sample, type: 'other' },
    { ...sample, category: 'Зарплата' }, // income category for an expense
    { ...sample, date: '2026-02-31' },
    { ...sample, note: 'x'.repeat(101) },
  ];

  for (const body of bad) {
    const response = await request('/api/transactions', { method: 'POST', body });
    assert.equal(response.status, 400, JSON.stringify(body));
  }
});

test('POST rejects malformed JSON', async () => {
  const response = await fetch(`${baseUrl}/api/transactions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{bad',
  });
  assert.equal(response.status, 400);
});

test('amounts keep kopeck precision', async () => {
  const created = await request('/api/transactions', {
    method: 'POST',
    body: { ...sample, amount: 0.1 + 0.2, note: 'precision' },
  });
  assert.equal(created.data.amount, 0.3);
});

test('GET filters by month, type, category and Cyrillic search', async () => {
  await request('/api/transactions', {
    method: 'POST',
    body: { type: 'income', amount: 1000, category: 'Зарплата', date: '2026-11-05', note: 'Аванс' },
  });

  const november = await request('/api/transactions?month=2026-11');
  assert.ok(november.data.length >= 1);
  assert.ok(november.data.every((item) => item.date.startsWith('2026-11')));

  const income = await request('/api/transactions?type=income');
  assert.ok(income.data.every((item) => item.type === 'income'));

  const byCategory = await request(`/api/transactions?category=${encodeURIComponent('Зарплата')}`);
  assert.ok(byCategory.data.every((item) => item.category === 'Зарплата'));

  const search = await request(`/api/transactions?search=${encodeURIComponent('такси')}`);
  assert.ok(search.data.length >= 1);
  assert.ok(search.data.every((item) => item.note.toLowerCase().includes('такси')));

  const badMonth = await request('/api/transactions?month=oops');
  assert.equal(badMonth.status, 400);
});

test('results are sorted newest first', async () => {
  const { data } = await request('/api/transactions');
  const dates = data.map((item) => item.date);
  assert.deepEqual(dates, [...dates].sort().reverse());
});

test('DELETE removes a transaction, second delete is 404', async () => {
  const created = await request('/api/transactions', { method: 'POST', body: sample });
  const first = await request(`/api/transactions/${created.data.id}`, { method: 'DELETE' });
  assert.equal(first.status, 204);

  const second = await request(`/api/transactions/${created.data.id}`, { method: 'DELETE' });
  assert.equal(second.status, 404);
});

test('import keeps valid items and skips duplicates', async () => {
  const items = [
    { ...sample, id: 'legacy-1', createdAt: '2025-01-01T00:00:00.000Z' },
    { ...sample, id: 'legacy-2', amount: -1 },
  ];

  const first = await request('/api/transactions/import', { method: 'POST', body: { transactions: items } });
  assert.deepEqual(first.data, { received: 2, valid: 1, imported: 1 });

  const again = await request('/api/transactions/import', { method: 'POST', body: { transactions: items } });
  assert.equal(again.data.imported, 0);
});

test('serves static files and never files outside public/', async () => {
  const index = await fetch(`${baseUrl}/`);
  assert.equal(index.status, 200);
  assert.match(index.headers.get('content-type'), /text\/html/);

  assert.equal((await fetch(`${baseUrl}/server/db.js`)).status, 404);
  assert.equal((await fetch(`${baseUrl}/..%2Fserver%2Fdb.js`)).status, 404);
  assert.equal((await fetch(`${baseUrl}/api/unknown`)).status, 404);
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
