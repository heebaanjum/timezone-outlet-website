const crypto = require('crypto');
const { ConfigError } = require('./errors');
const { safeEqual } = require('./security');

function creds() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    throw new ConfigError('Razorpay is not configured (missing RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET).');
  }
  return { keyId, keySecret };
}

// amountInRupees: whole rupees (e.g. 11500). Razorpay's API wants paise.
async function createOrder(amountInRupees, receipt) {
  const { keyId, keySecret } = creds();
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64'),
    },
    body: JSON.stringify({
      amount: Math.round(amountInRupees * 100),
      currency: 'INR',
      receipt,
      notes: { order_number: receipt },
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Razorpay order creation failed: ${res.status} ${body}`);
  }
  return res.json();
}

// Checkout callback signature: HMAC of "order_id|payment_id" with the key secret.
function verifySignature({ orderId, paymentId, signature }) {
  const { keySecret } = creds();
  const expected = crypto.createHmac('sha256', keySecret).update(`${orderId}|${paymentId}`).digest('hex');
  return safeEqual(expected, signature);
}

// Webhook signature: HMAC of the exact raw request body with the webhook secret.
function verifyWebhookSignature(rawBody, signature) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) {
    throw new ConfigError('The Razorpay webhook is not configured (missing RAZORPAY_WEBHOOK_SECRET).');
  }
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  return safeEqual(expected, signature);
}

module.exports = { createOrder, verifySignature, verifyWebhookSignature, creds };
