// Shiprocket's API itself requires an account email/password at its login
// endpoint (not a separate API key) — that's their integration's design,
// not something we chose. The credential only ever lives in a Vercel
// environment variable and is used server-to-server here.
const BASE = 'https://apiv2.shiprocket.in/v1/external';

let cachedToken = null;
let cachedAt = 0;
const TOKEN_TTL_MS = 9 * 24 * 60 * 60 * 1000; // Shiprocket tokens last ~10 days

async function getToken() {
  if (cachedToken && Date.now() - cachedAt < TOKEN_TTL_MS) return cachedToken;

  const email = process.env.SHIPROCKET_EMAIL;
  const password = process.env.SHIPROCKET_PASSWORD;
  if (!email || !password) {
    throw new Error('Shiprocket is not configured (missing SHIPROCKET_EMAIL / SHIPROCKET_PASSWORD).');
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

// order: { orderId, lines, total, paymentMethod, customer: {name, email, phone, address, city, state, pincode} }
async function createOrder(order) {
  const token = await getToken();
  const pickupLocation = process.env.SHIPROCKET_PICKUP_LOCATION;
  if (!pickupLocation) {
    throw new Error('Shiprocket is not configured (missing SHIPROCKET_PICKUP_LOCATION).');
  }

  const [firstName, ...rest] = order.customer.name.trim().split(/\s+/);
  const lastName = rest.join(' ') || firstName;

  const payload = {
    order_id: order.orderId,
    order_date: new Date().toISOString().slice(0, 16).replace('T', ' '),
    pickup_location: pickupLocation,
    billing_customer_name: firstName,
    billing_last_name: lastName,
    billing_address: order.customer.address,
    billing_city: order.customer.city,
    billing_pincode: order.customer.pincode,
    billing_state: order.customer.state,
    billing_country: 'India',
    billing_email: order.customer.email,
    billing_phone: order.customer.phone,
    shipping_is_billing: true,
    order_items: order.lines.map((l) => ({
      name: l.product.name,
      sku: l.product.id,
      units: l.qty,
      selling_price: l.product.price,
    })),
    payment_method: order.paymentMethod, // 'Prepaid' | 'COD'
    sub_total: order.total,
    length: 15,
    breadth: 12,
    height: 8,
    weight: 0.4,
  };

  const res = await fetch(`${BASE}/orders/create/adhoc`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`Shiprocket order creation failed: ${res.status} ${JSON.stringify(body)}`);
  }
  return body;
}

module.exports = { createOrder };
