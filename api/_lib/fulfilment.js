// Everything that happens after an order is confirmed: creating it in
// Shiprocket (exactly once), applying courier status updates, and sending
// the matching customer notifications.
const { query } = require('./db');
const { getOrderById, getOrderItems } = require('./orders');
const shiprocket = require('./shiprocket');
const { notifyOrderEvent } = require('./notify');

// Creates the Shiprocket order unless it already exists or another request
// is creating it right now. Never throws for Shiprocket failures — the
// failure is recorded on the order so it can be retried.
async function ensureFulfilment(order) {
  const claim = await query(
    `UPDATE orders
        SET fulfilment_status = 'CREATING', fulfilment_attempts = fulfilment_attempts + 1,
            fulfilment_started_at = now(), updated_at = now()
      WHERE id = $1
        AND status = 'CONFIRMED'
        AND shiprocket_order_id IS NULL
        AND (fulfilment_status IN ('NOT_STARTED', 'FAILED')
             OR (fulfilment_status = 'CREATING' AND fulfilment_started_at < now() - interval '10 minutes'))
      RETURNING *`,
    [order.id]
  );
  const claimed = claim.rows[0];
  if (!claimed) return getOrderById(order.id);

  try {
    const items = await getOrderItems(claimed.id);
    const created = await shiprocket.createOrder(claimed, items);
    const saved = await query(
      `UPDATE orders
          SET fulfilment_status = 'CREATED', fulfilment_error = NULL,
              shiprocket_order_id = $2, shiprocket_shipment_id = $3,
              awb_code = NULLIF($4, ''), courier_name = NULLIF($5, ''), tracking_url = $6,
              updated_at = now()
        WHERE id = $1
        RETURNING *`,
      [claimed.id, created.shiprocketOrderId, created.shipmentId, created.awb, created.courier, shiprocket.trackingUrl(created.awb)]
    );
    return saved.rows[0];
  } catch (err) {
    console.error(`[fulfilment] Shiprocket order for ${claimed.order_number} failed:`, err.message);
    const saved = await query(
      "UPDATE orders SET fulfilment_status = 'FAILED', fulfilment_error = $2, updated_at = now() WHERE id = $1 RETURNING *",
      [claimed.id, String(err.message || err).slice(0, 500)]
    );
    return saved.rows[0];
  }
}

// Runs once an order is confirmed (COD placed, or online payment verified).
// Both steps are idempotent, so calling this again for the same order —
// from a retried callback or a webhook — does nothing new.
async function afterConfirmed(order) {
  const results = await Promise.allSettled([ensureFulfilment(order), notifyOrderEvent(order, 'order_confirmed')]);
  results.forEach((r) => {
    if (r.status === 'rejected') console.error(`[order ${order.order_number}] post-confirmation step failed:`, r.reason);
  });
}

// Maps Shiprocket's status text onto our delivery stages. Returns null for
// statuses that don't move the order forward (e.g. "PICKUP SCHEDULED").
function mapShipmentStatus(raw) {
  const s = String(raw || '').toUpperCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  if (s.includes('RTO') || s.includes('RETURN')) return 'RETURNED';
  if (s.includes('CANCEL')) return 'CANCELLED';
  if (s === 'DELIVERED') return 'DELIVERED';
  if (s.includes('OUT FOR DELIVERY')) return 'OUT_FOR_DELIVERY';
  if (
    s === 'SHIPPED' ||
    s === 'PICKED UP' ||
    s === 'IN TRANSIT' ||
    s === 'UNDELIVERED' ||
    s === 'DELAYED' ||
    s === 'MISROUTED' ||
    s.includes('DESTINATION HUB')
  ) {
    return 'SHIPPED';
  }
  return null;
}

const STAGE_RANK = { PROCESSING: 0, SHIPPED: 1, OUT_FOR_DELIVERY: 2, DELIVERED: 3 };
const STAGE_EVENT = { SHIPPED: 'shipped', OUT_FOR_DELIVERY: 'out_for_delivery', DELIVERED: 'delivered' };

// Applies a courier update (from the tracking webhook or a manual sync).
// Stages only move forward, so a late or repeated update can't undo a
// delivery or trigger a second notification.
async function applyShipmentUpdate(order, { awb, courier, rawStatus }) {
  const newAwb = String(awb || '').trim() || order.awb_code || null;
  const newCourier = String(courier || '').trim() || order.courier_name || null;
  const mapped = mapShipmentStatus(rawStatus);

  let stage = order.delivery_status;
  let advancedTo = null;
  if (mapped === 'RETURNED' || mapped === 'CANCELLED') {
    if (order.delivery_status !== 'DELIVERED') stage = mapped;
  } else if (mapped && order.delivery_status in STAGE_RANK && STAGE_RANK[mapped] > STAGE_RANK[order.delivery_status]) {
    stage = mapped;
    advancedTo = mapped;
  }

  const saved = await query(
    `UPDATE orders
        SET awb_code = $2, courier_name = $3, tracking_url = $4,
            shipment_status = COALESCE(NULLIF($5, ''), shipment_status),
            delivery_status = $6,
            shipped_at = CASE WHEN $6 IN ('SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED') THEN COALESCE(shipped_at, now()) ELSE shipped_at END,
            delivered_at = CASE WHEN $6 = 'DELIVERED' THEN COALESCE(delivered_at, now()) ELSE delivered_at END,
            updated_at = now()
      WHERE id = $1
      RETURNING *`,
    [order.id, newAwb, newCourier, shiprocket.trackingUrl(newAwb), String(rawStatus || '').trim().slice(0, 80), stage]
  );
  const updated = saved.rows[0];

  if (advancedTo) {
    await notifyOrderEvent(updated, STAGE_EVENT[advancedTo]);
  }
  return updated;
}

module.exports = { ensureFulfilment, afterConfirmed, applyShipmentUpdate, mapShipmentStatus };
