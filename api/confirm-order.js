const { priceCart } = require('./_lib/pricing');
const { verifySignature } = require('./_lib/razorpay');
const shiprocket = require('./_lib/shiprocket');

const REQUIRED_CUSTOMER_FIELDS = ['name', 'email', 'phone', 'address', 'city', 'state', 'pincode'];

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  try {
    const { items, customer, paymentMethod, razorpay_order_id, razorpay_payment_id, razorpay_signature } =
      req.body || {};

    const missing = REQUIRED_CUSTOMER_FIELDS.filter((f) => !customer || !String(customer[f] || '').trim());
    if (missing.length) {
      throw new Error(`Missing required field(s): ${missing.join(', ')}`);
    }
    if (!/^\d{6}$/.test(String(customer.pincode).trim())) {
      throw new Error('Pincode must be 6 digits.');
    }

    const { lines, total } = await priceCart(items);

    if (paymentMethod === 'Prepaid') {
      if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
        throw new Error('Missing payment confirmation details.');
      }
      const ok = verifySignature({
        orderId: razorpay_order_id,
        paymentId: razorpay_payment_id,
        signature: razorpay_signature,
      });
      if (!ok) throw new Error('Payment signature verification failed.');
    } else if (paymentMethod !== 'COD') {
      throw new Error('Unknown payment method.');
    }

    const orderId = `TZ${Date.now()}`;
    const shiprocketResult = await shiprocket.createOrder({
      orderId,
      lines,
      total,
      paymentMethod,
      customer,
    });

    res.status(200).json({ success: true, orderId, shiprocket: shiprocketResult });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
};
