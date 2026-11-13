// Shiprocket's API authenticates with an "API user" email/password (not a
// separate API key) — that's their design. The credential only ever lives
// in Vercel environment variables and is used server-to-server here.
const { ConfigError } = require('./errors');

const BASE = 'https://apiv2.shiprocket.in/v1/external';

let cachedToken = null;
let cachedAt = 0;
const TOKEN_TTL_MS = 8 * 24 * 60 * 60 * 1000; // Shiprocket tokens last ~10 days

async function getToken() {
  if (cachedToken && Date.now() - cachedAt < TOKEN_TTL_MS) return cachedToken;

  const email = process.env.SHIPROCKET_EMAIL;
  const password = process.env.SHIPROCKET_PASSWORD;
  if (!email || !password) {
    throw new ConfigError('Shiprocket is not configured (missing SHIPROCKET_EMAIL / SHIPROCKET_PASSWORD).');
  }

  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Shiprocket login failed: ${res.status} ${body}`);
  }
  const data = await res.json();
  cachedToken = data.token;
  cachedAt = Date.now();
  return cachedToken;
}

async function call(path, options, isRetry) {
  const token = await getToken();
  const res = await fetch(`${BASE}${path}`, {
    method: (options && options.method) || 'GET',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: options && options.body ? JSON.stringify(options.body) : undefined,
  });
  if (res.status === 401 && !isRetry) {
    cachedToken = null; // token expired early — log in again once
    return call(path, options, true);
  }
  const body = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, body };
}

function istTimestamp() {
  return new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 16).replace('T', ' ');
}

function trackingUrl(awb) {
  return awb ? `https://shiprocket.co/tracking/${encodeURIComponent(awb)}` : null;
}

// order: a row from the orders table; items: rows from order_items.
// Our order number is sent as Shiprocket's order_id, so the two systems
// share one reference.
async function createOrder(order, items) {
  const pickupLocation = process.env.SHIPROCKET_PICKUP_LOCATION;
  if (!pickupLocation) {
    throw new ConfigError('Shiprocket is not configured (missing SHIPROCKET_PICKUP_LOCATION).');
  }

  const [firstName, ...rest] = order.ship_name.trim().split(/\s+/);
  const lastName = rest.join(' ') || firstName;

  const payload = {
    order_id: order.order_number,
    order_date: istTimestamp(),
    pickup_location: pickupLocation,
    billing_customer_name: firstName,
    billing_last_name: lastName,
    billing_address: order.ship_address,
    billing_address_2: order.ship_landmark || '',
    billing_city: order.ship_city,
    billing_pincode: order.ship_pincode,
    billing_state: order.ship_state,
    billing_country: 'India',
    billing_email: order.ship_email,
    billing_phone: order.ship_phone,
    shipping_is_billing: true,
    order_items: items.map((i) => ({
      name: i.name,
      sku: i.product_id,
      units: i.qty,
      selling_price: i.unit_price,
    })),
    payment_method: order.payment_method === 'COD' ? 'COD' : 'Prepaid',
    sub_total: order.subtotal,
    length: 15,
    breadth: 12,
    height: 8,
    weight: 0.4,
  };

  const { ok, status, body } = await call('/orders/create/adhoc', { method: 'POST', body: payload });
  if (!ok || !body || !body.order_id) {
    throw new Error(`Shiprocket order creation failed: ${status} ${JSON.stringify(body).slice(0, 400)}`);
  }
  return {
    shiprocketOrderId: String(body.order_id),
    shipmentId: body.shipment_id ? String(body.shipment_id) : null,
    awb: body.awb_code ? String(body.awb_code).trim() : '',
    courier: body.courier_name ? String(body.courier_name).trim() : '',
  };
}

// Reads the current AWB / courier / status for an order already in Shiprocket.
async function fetchShipment(shiprocketOrderId) {
  const { ok, status, body } = await call(`/orders/show/${encodeURIComponent(shiprocketOrderId)}`);
  if (!ok) {
    throw new Error(`Shiprocket order lookup failed: ${status} ${JSON.stringify(body).slice(0, 300)}`);
  }
  const data = body && body.data ? body.data : body || {};
  let shipment = data.shipments;
  if (Array.isArray(shipment)) shipment = shipment[0];
  shipment = shipment || {};
  const awb = shipment.awb || shipment.awb_code || (data.awb_data && data.awb_data.awb) || '';
  return {
    awb: String(awb || '').trim(),
    courier: String(shipment.courier || shipment.courier_name || shipment.sr_courier_name || '').trim(),
    rawStatus: String(data.status || shipment.status || '').trim(),
  };
}

module.exports = { createOrder, fetchShipment, trackingUrl };
