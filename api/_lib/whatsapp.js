// WhatsApp order updates through Meta's WhatsApp Cloud API. Business-
// initiated messages must use pre-approved templates; the four template
// names and their {{n}} placeholders below must match what is approved in
// WhatsApp Manager (see SETUP.md for the exact text).
// send() returns { status: 'SENT', providerId } or { status: 'SKIPPED', error }
// and throws if Meta rejects the message.
const TEMPLATES = {
  order_confirmed: 'tz_order_confirmed', // {{1}} name, {{2}} order ID, {{3}} total, {{4}} payment method
  shipped: 'tz_order_shipped', // {{1}} name, {{2}} order ID, {{3}} tracking link
  out_for_delivery: 'tz_out_for_delivery', // {{1}} name, {{2}} order ID, {{3}} tracking link
  delivered: 'tz_order_delivered', // {{1}} name, {{2}} order ID
};

function isConfigured() {
  return !!(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

// Template parameters can't contain newlines, tabs or long runs of spaces.
function param(value) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, 200) || '-';
}

function parameters(order, event) {
  const firstName = order.ship_name.trim().split(/\s+/)[0];
  const tracking = order.tracking_url || 'the tracking link in your email';
  if (event === 'order_confirmed') {
    return [
      firstName,
      order.order_number,
      'Rs. ' + Number(order.subtotal).toLocaleString('en-IN'),
      order.payment_method === 'COD' ? 'Cash on Delivery' : 'Paid online',
    ];
  }
  if (event === 'delivered') return [firstName, order.order_number];
  return [firstName, order.order_number, tracking];
}

async function send(order, event) {
  if (!order.whatsapp_opt_in) {
    return { status: 'SKIPPED', error: 'Customer did not opt in to WhatsApp updates.' };
  }
  if (!isConfigured()) {
    return { status: 'SKIPPED', error: 'WhatsApp is not configured (missing WHATSAPP_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID).' };
  }

  const version = process.env.WHATSAPP_API_VERSION || 'v24.0';
  const url = `https://graph.facebook.com/${version}/${encodeURIComponent(process.env.WHATSAPP_PHONE_NUMBER_ID)}/messages`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: `91${order.ship_phone}`,
      type: 'template',
      template: {
        name: TEMPLATES[event],
        language: { code: process.env.WHATSAPP_TEMPLATE_LANG || 'en' },
        components: [
          {
            type: 'body',
            parameters: parameters(order, event).map((text) => ({ type: 'text', text: param(text) })),
          },
        ],
      },
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = body && body.error ? body.error.message || JSON.stringify(body.error) : `HTTP ${res.status}`;
    throw new Error(`WhatsApp send failed: ${String(detail).slice(0, 300)}`);
  }
  const id = body && Array.isArray(body.messages) && body.messages[0] ? body.messages[0].id : null;
  return { status: 'SENT', providerId: id ? String(id) : null };
}

module.exports = { send, isConfigured, TEMPLATES };
