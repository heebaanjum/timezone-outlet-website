// Order emails, sent over SMTP (Gmail by default, using an app password).
// send() returns { status: 'SENT', providerId } or { status: 'SKIPPED', error }
// and throws if the mail server rejects the message.
let transporter = null;

function isConfigured() {
  return !!(process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getTransport() {
  if (!transporter) {
    const nodemailer = require('nodemailer');
    const port = Number(process.env.SMTP_PORT || 465);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 12000,
    });
  }
  return transporter;
}

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function inr(n) {
  return '₹' + Number(n || 0).toLocaleString('en-IN');
}

function paymentLabels(order) {
  const method = order.payment_method === 'COD' ? 'Cash on Delivery' : 'Online payment (Razorpay)';
  const status =
    { PAID: 'Paid', UNPAID: 'To be paid on delivery', PENDING: 'Pending', FAILED: 'Failed' }[order.payment_status] ||
    order.payment_status;
  return { method, status };
}

const COPY = {
  order_confirmed: {
    subject: (o) => `Order confirmed – ${o.order_number}`,
    heading: 'Your order is confirmed',
    intro: 'Thank you for shopping with Timezone Outlet. We have received your order and are getting it ready to ship.',
  },
  shipped: {
    subject: (o) => `Your order ${o.order_number} is on its way`,
    heading: 'Your order has been dispatched',
    intro: 'Good news — your watch has been handed to the courier and is on its way to you.',
  },
  out_for_delivery: {
    subject: (o) => `Out for delivery – order ${o.order_number}`,
    heading: 'Your order is out for delivery',
    intro: 'Your watch is out for delivery and should reach you today. Please keep your phone handy for the courier.',
  },
  delivered: {
    subject: (o) => `Delivered – order ${o.order_number}`,
    heading: 'Your order has been delivered',
    intro: 'Your watch has been delivered. We hope you love it — thank you for choosing Timezone Outlet.',
  },
};

function addressLines(order) {
  return [
    order.ship_name,
    order.ship_address,
    order.ship_landmark,
    `${order.ship_city}, ${order.ship_state} ${order.ship_pincode}`,
    `Phone: +91 ${order.ship_phone}`,
  ].filter(Boolean);
}

function render(order, items, event) {
  const copy = COPY[event];
  const pay = paymentLabels(order);
  const firstName = order.ship_name.trim().split(/\s+/)[0];
  const tracking = order.tracking_url || '';
  const address = addressLines(order);

  const textLines = [
    `Hi ${firstName},`,
    '',
    copy.intro,
    '',
    `Order ID: ${order.order_number}`,
  ];
  if (tracking) textLines.push(`Track your order: ${tracking}`);
  if (order.awb_code) textLines.push(`Tracking number (AWB): ${order.awb_code}${order.courier_name ? ' – ' + order.courier_name : ''}`);
  textLines.push('', 'Order summary:');
  items.forEach((i) => textLines.push(`  ${i.qty} x ${i.name} – ${inr(i.qty * i.unit_price)}`));
  textLines.push(
    `Total: ${inr(order.subtotal)}`,
    '',
    `Payment method: ${pay.method}`,
    `Payment status: ${pay.status}`,
    '',
    'Delivery address:',
    ...address.map((l) => `  ${l}`),
    '',
    'Questions? Reply to this email or message @timezone_outlet on Instagram.',
    '',
    'Timezone Outlet'
  );

  const itemRows = items
    .map(
      (i) => `<tr>
        <td style="padding:8px 0;border-bottom:1px solid #eee;">${esc(i.qty)} &times; ${esc(i.name)}</td>
        <td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right;white-space:nowrap;">${esc(inr(i.qty * i.unit_price))}</td>
      </tr>`
    )
    .join('');

  const trackingBlock = tracking
    ? `<p style="margin:20px 0;"><a href="${esc(tracking)}" style="background:#1b1915;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:999px;display:inline-block;">Track your order</a></p>
       <p style="margin:0 0 16px;font-size:13px;color:#78705f;">Tracking number (AWB): ${esc(order.awb_code || '')}${order.courier_name ? ' &ndash; ' + esc(order.courier_name) : ''}</p>`
    : '';

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#1b1915;max-width:560px;margin:0 auto;padding:24px;">
    <p style="letter-spacing:3px;font-size:13px;margin:0 0 24px;">TIMEZONE OUTLET</p>
    <h1 style="font-size:22px;margin:0 0 12px;">${esc(copy.heading)}</h1>
    <p style="margin:0 0 8px;">Hi ${esc(firstName)},</p>
    <p style="margin:0 0 16px;line-height:1.5;">${esc(copy.intro)}</p>
    <p style="margin:0 0 4px;"><strong>Order ID:</strong> ${esc(order.order_number)}</p>
    ${trackingBlock}
    <h2 style="font-size:15px;margin:24px 0 4px;">Order summary</h2>
    <table style="width:100%;border-collapse:collapse;font-size:14px;">
      ${itemRows}
      <tr>
        <td style="padding:10px 0;font-weight:bold;">Total</td>
        <td style="padding:10px 0;font-weight:bold;text-align:right;">${esc(inr(order.subtotal))}</td>
      </tr>
    </table>
    <p style="margin:16px 0 4px;"><strong>Payment method:</strong> ${esc(pay.method)}</p>
    <p style="margin:0 0 16px;"><strong>Payment status:</strong> ${esc(pay.status)}</p>
    <h2 style="font-size:15px;margin:24px 0 4px;">Delivery address</h2>
    <p style="margin:0;line-height:1.5;">${address.map(esc).join('<br/>')}</p>
    <p style="margin:28px 0 0;font-size:13px;color:#78705f;">Questions? Reply to this email or message @timezone_outlet on Instagram.</p>
  </div>`;

  return { subject: copy.subject(order), text: textLines.join('\n'), html };
}

async function send(order, items, event) {
  if (!isConfigured()) {
    return { status: 'SKIPPED', error: 'Email is not configured (missing SMTP_USER / SMTP_PASS).' };
  }
  const message = render(order, items, event);
  const from = process.env.EMAIL_FROM || `"Timezone Outlet" <${process.env.SMTP_USER}>`;
  const info = await getTransport().sendMail({
    from,
    to: order.ship_email,
    replyTo: process.env.SMTP_USER,
    subject: message.subject,
    text: message.text,
    html: message.html,
  });
  return { status: 'SENT', providerId: info && info.messageId ? String(info.messageId) : null };
}

module.exports = { send, render, isConfigured };
