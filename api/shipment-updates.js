// Shiprocket tracking webhook: Shiprocket calls this whenever a shipment's
// status changes. It carries the AWB number, so this is also how the AWB
// and tracking link reach our records after the courier is assigned.
//
// Shiprocket sends the token configured in its panel as the `x-api-key`
// header; requests without the right token are rejected.
const { safeEqual } = require('./_lib/security');
const orders = require('./_lib/orders');
const { applyShipmentUpdate } = require('./_lib/fulfilment');

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const token = process.env.SHIPROCKET_WEBHOOK_TOKEN;
  if (!token) {
    res.status(503).json({ error: 'Shipment updates are not configured (missing SHIPROCKET_WEBHOOK_TOKEN).' });
    return;
  }
  if (!safeEqual(req.headers['x-api-key'], token)) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const order = await orders.findOrderForShipment({
      shiprocketOrderId: body.sr_order_id,
      orderNumber: body.order_id,
      awb: body.awb,
    });
    if (!order) {
      res.status(200).json({ ok: true, matched: false });
      return;
    }
    await applyShipmentUpdate(order, {
      awb: body.awb,
      courier: body.courier_name,
      rawStatus: body.current_status || body.shipment_status,
    });
    res.status(200).json({ ok: true, matched: true });
  } catch (err) {
    console.error('[shipment-updates]', err);
    res.status(500).json({ error: 'Processing failed' });
  }
};
