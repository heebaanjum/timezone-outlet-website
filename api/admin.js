// Admin dashboard API. Every call is POST { action, ... } and, apart from
// `login`, requires the signed session cookie. Customer data is only ever
// returned from here.
const { UserError, sendError } = require('./_lib/errors');
const { isSameOrigin, clientIp } = require('./_lib/security');
const auth = require('./_lib/admin-auth');
const { query } = require('./_lib/db');
const orders = require('./_lib/orders');
const shiprocket = require('./_lib/shiprocket');
const { ensureFulfilment, applyShipmentUpdate } = require('./_lib/fulfilment');
const { resendNotification } = require('./_lib/notify');

const MAX_FAILED_LOGINS = 8;

const ORDER_COLUMNS = `
  o.id, o.order_number, o.customer_id, o.status, o.payment_method, o.payment_status, o.subtotal,
  o.ship_name, o.ship_email, o.ship_phone, o.ship_address, o.ship_landmark, o.ship_city, o.ship_state, o.ship_pincode,
  o.address_verified, o.whatsapp_opt_in, o.razorpay_payment_id, o.payment_error,
  o.fulfilment_status, o.fulfilment_error, o.shiprocket_order_id, o.shiprocket_shipment_id,
  o.awb_code, o.courier_name, o.tracking_url, o.shipment_status, o.delivery_status,
  o.created_at, o.paid_at, o.shipped_at, o.delivered_at,
  (SELECT COALESCE(json_agg(json_build_object('name', i.name, 'qty', i.qty, 'unit_price', i.unit_price) ORDER BY i.id), '[]'::json)
     FROM order_items i WHERE i.order_id = o.id) AS items,
  (SELECT COALESCE(json_agg(json_build_object('id', n.id, 'channel', n.channel, 'event', n.event, 'status', n.status,
                                             'error', n.error, 'updated_at', n.updated_at) ORDER BY n.id), '[]'::json)
     FROM notifications n WHERE n.order_id = o.id) AS notifications`;

function searchPattern(q) {
  const text = String(q || '').trim().slice(0, 80);
  if (!text) return { q: '', pattern: '' };
  return { q: text, pattern: '%' + text.replace(/[\\%_]/g, '\\$&') + '%' };
}

async function login(req, res, body) {
  const ip = clientIp(req);
  const recent = await query(
    "SELECT count(*)::int AS n FROM admin_login_attempts WHERE ip = $1 AND succeeded = FALSE AND attempted_at > now() - interval '15 minutes'",
    [ip]
  );
  if (recent.rows[0].n >= MAX_FAILED_LOGINS) {
    res.status(429).json({ error: 'Too many attempts. Please wait 15 minutes and try again.' });
    return;
  }
  const ok = typeof body.password === 'string' && auth.checkPassword(body.password);
  await query('INSERT INTO admin_login_attempts (ip, succeeded) VALUES ($1, $2)', [ip, ok]);
  await query("DELETE FROM admin_login_attempts WHERE attempted_at < now() - interval '7 days'");
  if (!ok) {
    res.status(401).json({ error: 'Incorrect password.' });
    return;
  }
  res.setHeader('Set-Cookie', auth.sessionCookie());
  res.status(200).json({ ok: true });
}

async function listOrders(body) {
  const { q, pattern } = searchPattern(body.q);
  const r = await query(
    `SELECT ${ORDER_COLUMNS}, c.name AS customer_name
       FROM orders o JOIN customers c ON c.id = o.customer_id
      WHERE ($1::text = '' OR o.order_number ILIKE $2 OR o.ship_name ILIKE $2 OR o.ship_email ILIKE $2
             OR o.ship_phone LIKE $2 OR o.awb_code ILIKE $2 OR c.name ILIKE $2 OR c.email ILIKE $2 OR c.phone LIKE $2)
      ORDER BY o.created_at DESC
      LIMIT 100`,
    [q, pattern]
  );
  return { orders: r.rows };
}

async function listCustomers(body) {
  const { q, pattern } = searchPattern(body.q);
  const r = await query(
    `SELECT c.id, c.name, c.email, c.phone, c.whatsapp_opt_in, c.created_at,
            count(o.id)::int AS order_count,
            COALESCE(sum(o.subtotal) FILTER (WHERE o.status = 'CONFIRMED'), 0)::int AS confirmed_value,
            max(o.created_at) AS last_order_at
       FROM customers c LEFT JOIN orders o ON o.customer_id = c.id
      WHERE ($1::text = '' OR c.name ILIKE $2 OR c.email ILIKE $2 OR c.phone LIKE $2
             OR EXISTS (SELECT 1 FROM orders x
                         WHERE x.customer_id = c.id
                           AND (x.order_number ILIKE $2 OR x.ship_name ILIKE $2 OR x.ship_email ILIKE $2 OR x.ship_phone LIKE $2)))
      GROUP BY c.id
      ORDER BY max(o.created_at) DESC NULLS LAST, c.id DESC
      LIMIT 100`,
    [q, pattern]
  );
  return { customers: r.rows };
}

async function getCustomer(body) {
  const id = String(body.id || '');
  if (!/^\d{1,18}$/.test(id)) throw new UserError('Unknown customer.');
  const c = await query('SELECT id, name, email, phone, whatsapp_opt_in, created_at FROM customers WHERE id = $1', [id]);
  if (!c.rows[0]) throw new UserError('Unknown customer.');
  const o = await query(
    `SELECT ${ORDER_COLUMNS} FROM orders o WHERE o.customer_id = $1 ORDER BY o.created_at DESC LIMIT 200`,
    [id]
  );
  return { customer: c.rows[0], orders: o.rows };
}

async function loadOrder(body) {
  const id = String(body.orderId || '');
  if (!/^\d{1,18}$/.test(id)) throw new UserError('Unknown order.');
  const order = await orders.getOrderById(id);
  if (!order) throw new UserError('Unknown order.');
  return order;
}

async function syncShipment(body) {
  const order = await loadOrder(body);
  if (!order.shiprocket_order_id) throw new UserError('This order has not been created in Shiprocket yet.');
  const info = await shiprocket.fetchShipment(order.shiprocket_order_id);
  await applyShipmentUpdate(order, info);
  return { ok: true };
}

async function retryFulfilment(body) {
  const order = await loadOrder(body);
  if (order.status !== 'CONFIRMED') throw new UserError('Only confirmed orders can be sent to Shiprocket.');
  const updated = await ensureFulfilment(order);
  if (updated.fulfilment_status !== 'CREATED') {
    throw new UserError(updated.fulfilment_error || 'Shiprocket did not accept the order. Please try again.');
  }
  return { ok: true };
}

async function resend(body) {
  const id = String(body.notificationId || '');
  if (!/^\d{1,18}$/.test(id)) throw new UserError('Unknown notification.');
  const status = await resendNotification(id);
  if (status === null) throw new UserError('This notification has already been sent or is being sent.');
  return { ok: true, status };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  if (!isSameOrigin(req, true)) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const action = String(body.action || '');

    if (action === 'login') return await login(req, res, body);
    if (action === 'logout') {
      res.setHeader('Set-Cookie', auth.clearCookie());
      res.status(200).json({ ok: true });
      return;
    }
    if (!auth.isAuthenticated(req)) {
      res.status(401).json({ error: 'Please sign in.' });
      return;
    }

    let result;
    if (action === 'session') result = { ok: true };
    else if (action === 'orders') result = await listOrders(body);
    else if (action === 'customers') result = await listCustomers(body);
    else if (action === 'customer') result = await getCustomer(body);
    else if (action === 'sync-shipment') result = await syncShipment(body);
    else if (action === 'retry-fulfilment') result = await retryFulfilment(body);
    else if (action === 'resend-notification') result = await resend(body);
    else throw new UserError('Unknown action.');

    res.status(200).json(result);
  } catch (err) {
    sendError(res, err, 'admin');
  }
};
