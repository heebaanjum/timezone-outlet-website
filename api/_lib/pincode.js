// PIN code lookup via India Post's public directory (no key needed).
// Returns { status: 'ok', pincode, state, district, localities }
//      or { status: 'not_found' }
//      or { status: 'unavailable' } when the service can't be reached, in
// which case callers must not block the customer.
const { canonicalState } = require('./locations');

const cache = new Map();

async function lookupPincode(pincode) {
  if (!/^[1-9]\d{5}$/.test(pincode)) return { status: 'not_found' };
  if (cache.has(pincode)) return cache.get(pincode);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(`https://api.postalpincode.in/pincode/${pincode}`, { signal: controller.signal });
    if (!res.ok) return { status: 'unavailable' };
    const data = await res.json();
    const entry = Array.isArray(data) ? data[0] : null;
    if (!entry || typeof entry.Status !== 'string') return { status: 'unavailable' };

    let result;
    if (entry.Status !== 'Success' || !Array.isArray(entry.PostOffice) || !entry.PostOffice.length) {
      result = { status: 'not_found' };
    } else {
      const offices = entry.PostOffice;
      const localities = [];
      offices.forEach((o) => {
        if (o && o.Name && !localities.includes(o.Name) && localities.length < 30) localities.push(o.Name);
      });
      result = {
        status: 'ok',
        pincode,
        state: canonicalState(offices[0].State),
        district: String(offices[0].District || '').trim(),
        localities,
      };
    }
    cache.set(pincode, result);
    return result;
  } catch (err) {
    return { status: 'unavailable' };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { lookupPincode };
