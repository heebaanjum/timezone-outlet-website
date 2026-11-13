// Daily safety net (run by Vercel Cron, see vercel.json). Catches anything
// the live flow or the webhooks missed:
//  1. confirmed orders that never made it into Shiprocket,
//  2. shipments whose AWB / status we haven't heard about,
//  3. notifications that failed to send.
// Vercel calls this with "Authorization: Bearer <CRON_SECRET>".
const { safeEqual } = require('./_lib/security');
const { query } = require('./_lib/db');
const shiprocket = require('./_lib/shiprocket');
const { ensureFulfilment, applyShipmentUpdate } = require('./_lib/fulfilment');
const { resendNotification } = require('./_lib/notify');

module.exports = async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    res.status(503).json({ error: 'Daily sync is not configured (missing CRON_SECRET).' });
    return;
  }
  if (!safeEqual(req.headers.authorization, `Bearer ${secret}`)) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const summary = { fulfilmentRetried: 0, shipmentsSynced: 0, notificationsRetried: 0, errors: 0 };
  try {
    const unfulfilled = await query(
      `SELECT * FROM orders
        WHERE status = 'CONFIRMED' AND shiprocket_order_id IS NULL
          AND fulfilment_status IN ('NOT_STARTED', 'FAILED') AND fulfilment_attempts < 6
        ORDER BY created_at LIMIT 10`
    );
    for (const order of unfulfilled.rows) {
      await ensureFulfilment(order);
      summary.fulfilmentRetried++;
    }

    const inFlight = await query(
      `SELECT * FROM orders
        WHERE shiprocket_order_id IS NOT NULL
          AND delivery_status IN ('PROCESSING', 'SHIPPED', 'OUT_FOR_DELIVERY')
          AND created_at > now() - interval '45 days'
        ORDER BY updated_at LIMIT 25`
    );
    for (const order of inFlight.rows) {
      try {
        const info = await shiprocket.fetchShipment(order.shiprocket_order_id);
        await applyShipmentUpdate(order, info);
        summary.shipmentsSynced++;
      } catch (err) {
        console.error(`[cron-sync] shipment sync for ${order.order_number} failed:`, err.message);
        summary.errors++;
      }
    }

    const failed = await query(
      `SELECT id FROM notifications
        WHERE status = 'FAILED' AND attempts < 3 AND created_at > now() - interval '2 days'
        ORDER BY id LIMIT 20`
    );
    for (const row of failed.rows) {
      await resendNotification(row.id);
      summary.notificationsRetried++;
    }

    res.status(200).json({ ok: true, ...summary });
  } catch (err) {
    console.error('[cron-sync]', err);
    res.status(500).json({ error: 'Sync failed', ...summary });
  }
};
