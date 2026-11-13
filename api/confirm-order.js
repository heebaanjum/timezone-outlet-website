// Step 2 of an online payment. The browser hands over what Razorpay
// returned; nothing is trusted until the signature is verified here with
// the key secret. Only then is the saved order marked PAID and fulfilled.
// Calling this twice for the same payment is harmless.
const { UserError, sendError } = require('./_lib/errors');
const orders = require('./_lib/orders');
const razorpay = require('./_lib/razorpay');
const { afterConfirmed } = require('./_lib/fulfilment');

const ID_RE = /^[A-Za-z0-9_]{6,64}$/;

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const orderId = String(body.razorpay_order_id || '');
    const paymentId = String(body.razorpay_payment_id || '');
    const signature = String(body.razorpay_signature || '');

    if (!ID_RE.test(orderId) || !ID_RE.test(paymentId) || !/^[a-f0-9]{64}$/.test(signature)) {
      throw new UserError('Missing payment confirmation details.');
    }
    if (!razorpay.verifySignature({ orderId, paymentId, signature })) {
      res.status(400).json({ error: 'Payment verification failed.' });
      return;
    }

    const { order } = await orders.markPaid(orderId, paymentId);
    if (!order) {
      res.status(404).json({ error: 'We could not find the order for this payment.' });
      return;
    }

    await afterConfirmed(order);
    res.status(200).json({ success: true, orderNumber: order.order_number });
  } catch (err) {
    sendError(res, err, 'confirm-order');
  }
};
