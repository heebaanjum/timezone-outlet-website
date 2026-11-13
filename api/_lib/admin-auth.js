// Admin sign-in. One password (ADMIN_PASSWORD) and a signed, HttpOnly
// session cookie. The signing key is derived from the password, so
// changing the password signs everyone out.
const crypto = require('crypto');
const { ConfigError } = require('./errors');
const { safeEqual } = require('./security');

const COOKIE = 'tz_admin';
const SESSION_SECONDS = 12 * 60 * 60;

function password() {
  const value = process.env.ADMIN_PASSWORD || '';
  if (value.length < 10) {
    throw new ConfigError('The admin dashboard is not configured (set ADMIN_PASSWORD to at least 10 characters).');
  }
  return value;
}

function sign(expiry) {
  const key = crypto.createHash('sha256').update('tz-admin-session:' + password()).digest();
  return crypto.createHmac('sha256', key).update(String(expiry)).digest('hex');
}

function checkPassword(candidate) {
  return safeEqual(candidate, password());
}

function sessionCookie() {
  const expiry = Date.now() + SESSION_SECONDS * 1000;
  return `${COOKIE}=${expiry}.${sign(expiry)}; Path=/api/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_SECONDS}`;
}

function clearCookie() {
  return `${COOKIE}=; Path=/api/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}

function readCookie(req) {
  const header = String(req.headers.cookie || '');
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0 && part.slice(0, idx).trim() === COOKIE) return part.slice(idx + 1).trim();
  }
  return '';
}

function isAuthenticated(req) {
  const raw = readCookie(req);
  const dot = raw.indexOf('.');
  if (dot < 1) return false;
  const expiry = raw.slice(0, dot);
  const signature = raw.slice(dot + 1);
  if (!/^\d{10,16}$/.test(expiry) || Number(expiry) < Date.now()) return false;
  return safeEqual(signature, sign(expiry));
}

module.exports = { checkPassword, sessionCookie, clearCookie, isAuthenticated };
