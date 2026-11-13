// Sends order notifications and keeps a log row per (order, channel, event).
// The unique key on that triple is what prevents duplicates: whichever
// caller inserts the row first is the only one that sends.
const { query } = require('./db');
const { getOrderById, getOrderItems } = require('./orders');
const email = require('./email');
const whatsapp = require('./whatsapp');

const CHANNELS = ['email', 'whatsapp'];

async function deliver(notificationId, order, items, channel, event) {
  let outcome;
  try {
    outcome = channel === 'email' ? await email.send(order, items, event) : await whatsapp.send(order, event);
  } catch (err) {
    console.error(`[notify] ${channel} ${event} for ${order.order_number} failed:`, err.message);
    outcome = { status: 'FAILED', error: err.message };
  }
  await query(
    'UPDATE notifications SET status = $2, provider_message_id = $3, error = $4, updated_at = now() WHERE id = $1',
    [notificationId, outcome.status, outcome.providerId || null, outcome.error ? String(outcome.error).slice(0, 500) : null]
  );
  return outcome.status;
}

// Sends `event` on every channel that hasn't already handled it for this order.
async function notifyOrderEvent(order, event) {
  const items = await getOrderItems(order.id);
  await Promise.all(
    CHANNELS.map(async (channel) => {
      const claimed = await query(
        `INSERT INTO notifications (order_id, channel, event, status)
         VALUES ($1, $2, $3, 'SENDING')
         ON CONFLICT (order_id, channel, event) DO NOTHING
         RETURNING id`,
        [order.id, channel, event]
      );
      if (!claimed.rows[0]) return; // already sent, or being sent, by another request
      await deliver(claimed.rows[0].id, order, items, channel, event);
    })
  );
}

// Re-sends one logged notification that failed, was skipped, or got stuck.
// Returns the new status, or null if it isn't eligible (e.g. already sent).
async function resendNotification(notificationId) {
  const claimed = await query(
    `UPDATE notifications
        SET status = 'SENDING', attempts = attempts + 1, updated_at = now()
      WHERE id = $1
        AND (status IN ('FAILED', 'SKIPPED') OR (status = 'SENDING' AND updated_at < now() - interval '15 minutes'))
      RETURNING *`,
    [notificationId]
  );
  const row = claimed.rows[0];
  if (!row) return null;
  const order = await getOrderById(row.order_id);
  const items = await getOrderItems(row.order_id);
  return deliver(row.id, order, items, row.channel, row.event);
}

module.exports = { notifyOrderEvent, resendNotification };
