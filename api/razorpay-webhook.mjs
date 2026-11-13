// Razorpay webhook: the server-to-server confirmation that a payment was
// captured or failed. It makes the order correct even if the customer's
// browser closes before /api/confirm-order runs.
//
// Written as a web-standard handler so the exact raw body is available —
// the signature is computed over those bytes.
import razorpay from './_lib/razorpay.js';
import orders from './_lib/orders.js';
import fulfilment from './_lib/fulfilment.js';
import db from './_lib/db.js';

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status: status || 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function POST(request) {
  const raw = await request.text();
  const signature = request.headers.get('x-razorpay-signature') || '';

  let valid;
  try {
    valid = razorpay.verifyWebhookSignature(raw, signature);
  } catch (err) {
    console.error('[razorpay-webhook]', err.message);
    return json({ error: err.message }, 503);
  }
  if (!valid) return json({ error: 'Invalid signature' }, 401);

  let event;
  try {
    event = JSON.parse(raw);
  } catch (err) {
    return json({ error: 'Invalid JSON' }, 400);
  }

  const eventId = request.headers.get('x-razorpay-event-id') || '';

  try {
    if (eventId) {
      const seen = await db.query("SELECT 1 FROM webhook_events WHERE source = 'razorpay' AND event_id = $1", [eventId]);
      if (seen.rows[0]) return json({ ok: true, duplicate: true });
    }

    const payment = event && event.payload && event.payload.payment ? event.payload.payment.entity : null;

    if (payment && payment.order_id) {
      if (event.event === 'payment.captured' || event.event === 'order.paid') {
        const existing = await orders.getOrderByRazorpayId(payment.order_id);
        if (existing) {
          if (Number(payment.amount) !== existing.subtotal * 100) {
            console.error(
              `[razorpay-webhook] amount mismatch for ${existing.order_number}: paid ${payment.amount}, expected ${existing.subtotal * 100}`
            );
          } else {
            const { order } = await orders.markPaid(payment.order_id, payment.id);
            await fulfilment.afterConfirmed(order);
          }
        }
      } else if (event.event === 'payment.failed') {
        await orders.markPaymentFailed(payment.order_id, payment.error_description || payment.error_reason);
      }
    }

    // Recorded only after successful handling, so a delivery that failed
    // half-way is processed again on Razorpay's retry.
    if (eventId) {
      await db.query(
        "INSERT INTO webhook_events (source, event_id) VALUES ('razorpay', $1) ON CONFLICT (source, event_id) DO NOTHING",
        [eventId]
      );
    }
    return json({ ok: true });
  } catch (err) {
    console.error('[razorpay-webhook]', err);
    return json({ error: 'Processing failed' }, 500);
  }
}
