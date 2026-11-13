// Customer and order records. Every order is written here first, before
// any payment or shipping call, so an order is never lost if a later step
// fails.
const crypto = require('crypto');
const { query, withTransaction } = require('./db');

const ORDER_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I lookalikes

function newOrderNumber() {
  const ist = new Date(Date.now() + 5.5 * 3600 * 1000);
  const date = ist.toISOString().slice(2, 10).replace(/-/g, '');
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i++) suffix += ORDER_ALPHABET[bytes[i] % ORDER_ALPHABET.length];
  return `TZ${date}-${suffix}`;
}

// Creates the order (and the customer, if new) in one transaction.
// A repeat call with the same idempotencyKey returns the original order.
async function createOrder({ customer, lines, total, paymentMethod, whatsappOptIn, addressVerified, idempotencyKey }) {
  return withTransaction(async (c) => {
    // Serialise concurrent requests for the same phone number, so a double
    // submit can't create two customers or two orders.
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [customer.phone]);

    if (idempotencyKey) {
      const existing = await c.query('SELECT * FROM orders WHERE idempotency_key = $1', [idempotencyKey]);
      if (existing.rows[0]) return { order: existing.rows[0], created: false };
    }

    // Same phone or same email = same customer. A phone match wins.
    const found = await c.query(
      'SELECT * FROM customers WHERE phone = $1 OR email = $2 ORDER BY (phone = $1) DESC, id ASC LIMIT 1',
      [customer.phone, customer.email]
    );
    let customerRow = found.rows[0];
    if (customerRow) {
      await c.query(
        'UPDATE customers SET whatsapp_opt_in = $2, updated_at = now() WHERE id = $1',
        [customerRow.id, !!whatsappOptIn]
      );
    } else {
      const inserted = await c.query(
        'INSERT INTO customers (name, email, phone, whatsapp_opt_in) VALUES ($1, $2, $3, $4) RETURNING *',
        [customer.name, customer.email, customer.phone, !!whatsappOptIn]
      );
      customerRow = inserted.rows[0];
    }

    const isCod = paymentMethod === 'COD';
    const orderRes = await c.query(
      `INSERT INTO orders (
         order_number, customer_id, idempotency_key, status, payment_method, payment_status, subtotal,
         ship_name, ship_email, ship_phone, ship_address, ship_landmark, ship_city, ship_state, ship_pincode,
         address_verified, whatsapp_opt_in
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
       RETURNING *`,
      [
        newOrderNumber(),
        customerRow.id,
        idempotencyKey || null,
        isCod ? 'CONFIRMED' : 'PENDING_PAYMENT',
        isCod ? 'COD' : 'PREPAID',
        isCod ? 'UNPAID' : 'PENDING',
        total,
        customer.name,
        customer.email,
        customer.phone,
        customer.address,
        customer.landmark || '',
        customer.city,
        customer.state,
        customer.pincode,
        !!addressVerified,
        !!whatsappOptIn,
      ]
    );
    const order = orderRes.rows[0];

    for (const line of lines) {
      await c.query(
        'INSERT INTO order_items (order_id, product_id, name, qty, unit_price) VALUES ($1, $2, $3, $4, $5)',
        [order.id, line.product.id, line.product.name, line.qty, line.product.price]
      );
    }
    return { order, created: true };
  });
}

async function countRecentOrdersForPhone(phone) {
  const r = await query(
    "SELECT count(*)::int AS n FROM orders WHERE ship_phone = $1 AND created_at > now() - interval '1 hour'",
    [phone]
  );
  return r.rows[0].n;
}

async function attachRazorpayOrder(orderId, razorpayOrderId) {
  await query('UPDATE orders SET razorpay_order_id = $2, updated_at = now() WHERE id = $1', [orderId, razorpayOrderId]);
}

// Marks the order paid exactly once. Safe to call again from a retried
// callback or webhook: `newlyPaid` is false and nothing changes.
async function markPaid(razorpayOrderId, razorpayPaymentId) {
  const updated = await query(
    `UPDATE orders
        SET payment_status = 'PAID', status = 'CONFIRMED', razorpay_payment_id = $2,
            payment_error = NULL, paid_at = now(), updated_at = now()
      WHERE razorpay_order_id = $1 AND payment_status <> 'PAID'
      RETURNING *`,
    [razorpayOrderId, razorpayPaymentId]
  );
  if (updated.rows[0]) return { order: updated.rows[0], newlyPaid: true };
  const existing = await getOrderByRazorpayId(razorpayOrderId);
  return { order: existing, newlyPaid: false };
}

// Only a still-pending order can be marked failed; a paid one never is.
async function markPaymentFailed(razorpayOrderId, reason) {
  await query(
    `UPDATE orders
        SET payment_status = 'FAILED', status = 'PAYMENT_FAILED', payment_error = $2, updated_at = now()
      WHERE razorpay_order_id = $1 AND payment_status IN ('PENDING', 'FAILED')`,
    [razorpayOrderId, String(reason || 'Payment failed').slice(0, 300)]
  );
}

async function getOrderById(id) {
  const r = await query('SELECT * FROM orders WHERE id = $1', [id]);
  return r.rows[0] || null;
}

async function getOrderByRazorpayId(razorpayOrderId) {
  const r = await query('SELECT * FROM orders WHERE razorpay_order_id = $1', [razorpayOrderId]);
  return r.rows[0] || null;
}

// Finds the order a courier update refers to, by whichever reference it carries.
async function findOrderForShipment({ shiprocketOrderId, orderNumber, awb }) {
  if (shiprocketOrderId) {
    const r = await query('SELECT * FROM orders WHERE shiprocket_order_id = $1', [String(shiprocketOrderId)]);
    if (r.rows[0]) return r.rows[0];
  }
  if (orderNumber) {
    const r = await query('SELECT * FROM orders WHERE order_number = $1', [String(orderNumber)]);
    if (r.rows[0]) return r.rows[0];
  }
  if (awb) {
    const r = await query('SELECT * FROM orders WHERE awb_code = $1', [String(awb)]);
    if (r.rows[0]) return r.rows[0];
  }
  return null;
}

async function getOrderItems(orderId) {
  const r = await query('SELECT product_id, name, qty, unit_price FROM order_items WHERE order_id = $1 ORDER BY id', [orderId]);
  return r.rows;
}

module.exports = {
  createOrder,
  countRecentOrdersForPhone,
  attachRazorpayOrder,
  markPaid,
  markPaymentFailed,
  getOrderById,
  getOrderByRazorpayId,
  findOrderForShipment,
  getOrderItems,
};
