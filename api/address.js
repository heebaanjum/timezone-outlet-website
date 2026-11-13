// Address helpers for the checkout form. All calls are POST with a JSON
// body so nothing a customer types ends up in a URL.
//   { action: 'pincode', pincode }      -> state + district for a PIN code
//   { action: 'suggest', q, session }   -> address suggestions (Google Places)
//   { action: 'details', id, session }  -> the chosen suggestion, split into fields
// The Google key stays on the server; the browser never sees it.
const { lookupPincode } = require('./_lib/pincode');
const { canonicalState } = require('./_lib/locations');
const { isSameOrigin } = require('./_lib/security');

const PLACES = 'https://places.googleapis.com/v1';

function component(components, type) {
  const hit = components.find((c) => Array.isArray(c.types) && c.types.includes(type));
  return hit ? String(hit.longText || '').trim() : '';
}

function splitAddress(place) {
  const comps = Array.isArray(place.addressComponents) ? place.addressComponents : [];
  const get = (type) => component(comps, type);

  const city = get('locality') || get('administrative_area_level_3') || get('administrative_area_level_2');
  const state = canonicalState(get('administrative_area_level_1'));
  const pincode = get('postal_code').replace(/\s/g, '');

  const streetNumber = get('street_number');
  const route = get('route');
  const parts = [
    place.displayName && place.displayName.text,
    get('subpremise'),
    get('premise'),
    [streetNumber, route].filter(Boolean).join(' '),
    get('neighborhood'),
    get('sublocality_level_3'),
    get('sublocality_level_2'),
    get('sublocality_level_1'),
  ];

  // Keep each distinct part once, and drop anything that just repeats the
  // city, state or PIN (those have their own fields).
  const skip = [city, state, pincode, 'India'].filter(Boolean).map((s) => s.toLowerCase());
  const line = [];
  parts.forEach((p) => {
    const text = String(p || '').trim();
    if (!text) return;
    const lower = text.toLowerCase();
    if (skip.includes(lower)) return;
    if (line.some((existing) => existing.toLowerCase() === lower)) return;
    line.push(text);
  });

  return { line: line.join(', ').slice(0, 200), city, state, pincode: /^[1-9]\d{5}$/.test(pincode) ? pincode : '' };
}

async function suggest(req, res, body) {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) {
    res.status(501).json({ error: 'not_configured' });
    return;
  }
  if (!isSameOrigin(req, false)) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  const q = String(body.q || '').trim();
  const session = String(body.session || '');
  if (q.length < 3 || q.length > 120 || !/^[A-Za-z0-9-]{8,64}$/.test(session)) {
    res.status(200).json({ suggestions: [] });
    return;
  }
  const upstream = await fetch(`${PLACES}/places:autocomplete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key },
    body: JSON.stringify({ input: q, includedRegionCodes: ['in'], languageCode: 'en', sessionToken: session }),
  });
  if (!upstream.ok) {
    console.error('[address] Places autocomplete failed:', upstream.status, (await upstream.text()).slice(0, 300));
    res.status(502).json({ error: 'unavailable' });
    return;
  }
  const data = await upstream.json();
  const suggestions = (data.suggestions || [])
    .map((s) => s.placePrediction)
    .filter((p) => p && p.placeId)
    .slice(0, 6)
    .map((p) => ({
      id: p.placeId,
      main: (p.structuredFormat && p.structuredFormat.mainText && p.structuredFormat.mainText.text) || (p.text && p.text.text) || '',
      secondary: (p.structuredFormat && p.structuredFormat.secondaryText && p.structuredFormat.secondaryText.text) || '',
    }));
  res.status(200).json({ suggestions });
}

async function details(req, res, body) {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) {
    res.status(501).json({ error: 'not_configured' });
    return;
  }
  if (!isSameOrigin(req, false)) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  const id = String(body.id || '');
  const session = String(body.session || '');
  if (!/^[A-Za-z0-9_-]{10,300}$/.test(id) || !/^[A-Za-z0-9-]{8,64}$/.test(session)) {
    res.status(400).json({ error: 'Bad request' });
    return;
  }
  const upstream = await fetch(`${PLACES}/places/${id}?sessionToken=${session}&languageCode=en`, {
    headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'displayName,formattedAddress,addressComponents' },
  });
  if (!upstream.ok) {
    console.error('[address] Place details failed:', upstream.status, (await upstream.text()).slice(0, 300));
    res.status(502).json({ error: 'unavailable' });
    return;
  }
  res.status(200).json({ address: splitAddress(await upstream.json()) });
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    if (body.action === 'pincode') {
      const result = await lookupPincode(String(body.pincode || '').trim());
      res.status(result.status === 'unavailable' ? 503 : 200).json(result);
      return;
    }
    if (body.action === 'suggest') return await suggest(req, res, body);
    if (body.action === 'details') return await details(req, res, body);
    res.status(400).json({ error: 'Unknown action' });
  } catch (err) {
    console.error('[address]', err);
    res.status(502).json({ error: 'unavailable' });
  }
};
