const { priceCart } = require('./_lib/pricing');
const { createOrder, creds } = require('./_lib/razorpay');

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  try {
    const { items } = req.body || {};
    const { total } = await priceCart(items);
    const receipt = `tz_${Date.now()}`;
    const order = await createOrder(total, receipt);
    const { keyId } = creds();
    res.status(200).json({
      order_id: order.id,
      amount: order.amount,
      currency: order.currency,
      key_id: keyId,
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
};
