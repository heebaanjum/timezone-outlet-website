// Step 1 of checkout, for both payment methods. Validates everything on
// the server, saves the customer and the order, then either:
//  - COD: confirms the order and starts fulfilment, or
//  - Pay online: creates a Razorpay order for the saved (pending) order.
const { UserError, sendError } = require('./_lib/errors');
const { validateCustomer } = require('./_lib/validate');
const { lookupPincode } = require('./_lib/pincode');
const { priceCart } = require('./_lib/pricing');
const orders = require('./_lib/orders');
const razorpay = require('./_lib/razorpay');
const { afterConfirmed } = require('./_lib/fulfilment');

const MAX_ORDERS_PER_PHONE_PER_HOUR = 6;

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};

    const checked = validateCustomer(body.customer);
    if (!checked.ok) throw new UserError('Please check the highlighted fields.', checked.errors);
    const customer = checked.value;

    const paymentMethod = body.paymentMethod === 'COD' ? 'COD' : body.paymentMethod === 'Prepaid' ? 'PREPAID' : null;
    if (!paymentMethod) throw new UserError('Please choose a payment method.');

    if (!Array.isArray(body.items) || body.items.length > 30) throw new UserError('Your cart is empty.');

    // The PIN code must exist and belong to the chosen state. If the PIN
    // directory itself is unreachable we accept the address unverified
    // rather than block the sale.
    const pin = await lookupPincode(customer.pincode);
    if (pin.status === 'not_found') {
      throw new UserError('Please check the highlighted fields.', { pincode: 'We could not find this PIN code. Please check it.' });
    }
    if (pin.status === 'ok' && pin.state && pin.state !== customer.state) {
      throw new UserError('Please check the highlighted fields.', {
        state: `PIN code ${customer.pincode} is in ${pin.state}. Please correct the state or the PIN code.`,
      });
    }

    const { lines, total } = await priceCart(body.items);

    const idempotencyKey =
      typeof body.idempotencyKey === 'string' && /^[A-Za-z0-9-]{16,80}$/.test(body.idempotencyKey)
        ? body.idempotencyKey
        : null;

    if ((await orders.countRecentOrdersForPhone(customer.phone)) >= MAX_ORDERS_PER_PHONE_PER_HOUR) {
      res.status(429).json({ error: 'Too many orders from this number in a short time. Please try again later or contact us.' });
      return;
    }

    const { order } = await orders.createOrder({
      customer,
      lines,
      total,
      paymentMethod,
      whatsappOptIn: body.whatsappOptIn === true,
      addressVerified: pin.status === 'ok',
      idempotencyKey,
    });

    if (order.payment_method === 'COD') {
      await afterConfirmed(order);
      res.status(200).json({ orderNumber: order.order_number, paymentMethod: 'COD', status: 'CONFIRMED' });
      return;
    }

    if (order.payment_status === 'PAID') {
      res.status(200).json({ orderNumber: order.order_number, paymentMethod: 'PREPAID', status: 'CONFIRMED' });
      return;
    }

    let razorpayOrderId = order.razorpay_order_id;
    if (!razorpayOrderId) {
      const created = await razorpay.createOrder(order.subtotal, order.order_number);
      razorpayOrderId = created.id;
      await orders.attachRazorpayOrder(order.id, razorpayOrderId);
    }

    res.status(200).json({
      orderNumber: order.order_number,
      paymentMethod: 'PREPAID',
      status: 'PENDING_PAYMENT',
      razorpay: {
        order_id: razorpayOrderId,
        amount: order.subtotal * 100,
        currency: 'INR',
        key_id: razorpay.creds().keyId,
      },
    });
  } catch (err) {
    sendError(res, err, 'create-order');
  }
};
