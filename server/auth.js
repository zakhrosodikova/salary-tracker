'use strict';

const crypto = require('node:crypto');
const { promisify } = require('node:util');

const scrypt = promisify(crypto.scrypt);

const SESSION_COOKIE = 'sid';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const KEY_LENGTH = 64;
const MIN_PASSWORD_LENGTH = 8;
// scrypt is CPU-heavy, so very long passwords are rejected up front
const MAX_PASSWORD_LENGTH = 128;
const MAX_EMAIL_LENGTH = 254;

// ----- passwords -----

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, KEY_LENGTH);
  return `scrypt:${salt.toString('base64')}:${key.toString('base64')}`;
}

async function verifyPassword(password, stored) {
  const [scheme, saltBase64, keyBase64] = String(stored).split(':');

  if (scheme !== 'scrypt' || !saltBase64 || !keyBase64) {
    return false;
  }

  const expected = Buffer.from(keyBase64, 'base64');
  const actual = await scrypt(password, Buffer.from(saltBase64, 'base64'), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

// Used to spend the same time when the email is unknown, so login timing does not reveal accounts
let dummyHashPromise = null;
function getDummyHash() {
  dummyHashPromise ??= hashPassword('dummy-password-for-timing');
  return dummyHashPromise;
}

// ----- sessions -----

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function createSessionToken() {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, tokenHash: hashToken(token) };
}

function parseCookies(header) {
  const cookies = {};

  String(header ?? '')
    .split(';')
    .forEach((part) => {
      const index = part.indexOf('=');
      if (index > 0) {
        cookies[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
      }
    });

  return cookies;
}

function buildSessionCookie(token, { secure }) {
  const parts = [
    `${SESSION_COOKIE}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  if (secure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

function buildClearCookie({ secure }) {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`;
}

// ----- credentials -----

function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

// Returns { email, password } or { error }
function validateCredentials(body) {
  const email = normalizeEmail(body?.email);
  const password = body?.password;

  if (!email || email.length > MAX_EMAIL_LENGTH || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: 'Введите корректный email.' };
  }

  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    return { error: `Пароль должен быть от ${MIN_PASSWORD_LENGTH} до ${MAX_PASSWORD_LENGTH} символов.` };
  }

  return { email, password };
}

// ----- rate limiting (in memory, per process) -----

function createRateLimiter({ limit, windowMs }) {
  const hits = new Map();

  return {
    // Returns false when the key has exceeded the limit within the window
    hit(key) {
      const now = Date.now();
      let entry = hits.get(key);

      if (!entry || entry.resetAt <= now) {
        entry = { count: 0, resetAt: now + windowMs };
        hits.set(key, entry);

        // Drop stale entries now and then so the map cannot grow forever
        if (hits.size > 10000) {
          hits.forEach((value, mapKey) => value.resetAt <= now && hits.delete(mapKey));
        }
      }

      entry.count += 1;
      return entry.count <= limit;
    },

    reset(key) {
      hits.delete(key);
    },
  };
}

module.exports = {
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
};
