const crypto = require('crypto');

// Constant-time string comparison (hashing first so lengths never leak).
function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a == null ? '' : a)).digest();
  const hb = crypto.createHash('sha256').update(String(b == null ? '' : b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function requestHost(req) {
  return String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
}

// True when the browser says the request came from this site's own pages.
// Requests with no browser origin headers (curl, servers) return `fallback`.
function isSameOrigin(req, fallback) {
  const site = req.headers['sec-fetch-site'];
  if (site) return site === 'same-origin';
  const origin = req.headers.origin || req.headers.referer;
  if (!origin) return fallback;
  try {
    return new URL(origin).host === requestHost(req);
  } catch (e) {
    return false;
  }
}

function clientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || String(req.headers['x-real-ip'] || 'unknown');
}

module.exports = { safeEqual, isSameOrigin, clientIp };
