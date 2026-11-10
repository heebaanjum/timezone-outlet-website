// Checkout page: renders the cart, takes shipping details, then either
// - Prepaid: creates a Razorpay order server-side, opens Razorpay Checkout
//   (cards/UPI/netbanking/wallets — whatever's enabled on the Razorpay
//   dashboard), verifies the payment server-side, then pushes the order
//   to Shiprocket for fulfillment; or
// - COD: skips payment and pushes the order to Shiprocket directly as
//   Cash on Delivery.
(function () {
  const root = document.getElementById('checkout-content');
  if (!root) return;

  function render() {
    const cart = window.TZCart ? window.TZCart.get() : [];
    if (!cart.length) {
      root.innerHTML = `
        <div class="checkout-empty">
          <p>Your cart is empty.</p>
          <a class="btn btn--primary" href="index.html#catalogue">Browse the Catalogue</a>
        </div>
      `;
      return;
    }

    const subtotal = window.TZCart.subtotal();
    const itemsHTML = cart
      .map(
        (item) => `
        <div class="checkout-item">
          <img src="${item.image}" alt="${item.name}" />
          <div class="checkout-item__info">
            <strong>${item.name}</strong>
            <span>${item.qty} &times; ${window.TZCart.formatInr(item.price)}</span>
          </div>
          <div>${window.TZCart.formatInr(item.qty * item.price)}</div>
        </div>
      `
      )
      .join('');

    root.innerHTML = `
      <div class="checkout-items">${itemsHTML}</div>
      <div class="checkout-total"><span>Total</span><span>${window.TZCart.formatInr(subtotal)}</span></div>

      <form class="checkout-form" id="checkout-form">
        <div>
          <label for="co-name">Full name</label>
          <input id="co-name" name="name" required placeholder="Your name" />
        </div>
        <div>
          <label for="co-email">Email</label>
          <input id="co-email" name="email" type="email" required placeholder="you@example.com" />
        </div>
        <div>
          <label for="co-phone">Phone number</label>
          <input id="co-phone" name="phone" type="tel" required placeholder="10-digit mobile number" />
        </div>
        <div>
          <label for="co-address">Delivery address</label>
          <textarea id="co-address" name="address" rows="3" required placeholder="House/street, locality"></textarea>
        </div>
        <div class="checkout-form__row">
          <div>
            <label for="co-city">City</label>
            <input id="co-city" name="city" required placeholder="City" />
          </div>
          <div>
            <label for="co-state">State</label>
            <input id="co-state" name="state" required placeholder="State" />
          </div>
          <div>
            <label for="co-pincode">PIN code</label>
            <input id="co-pincode" name="pincode" required placeholder="6-digit PIN" inputmode="numeric" pattern="\\d{6}" />
          </div>
        </div>

        <div>
          <label>Payment method</label>
          <div class="payment-options">
            <label class="payment-option">
              <input type="radio" name="paymentMethod" value="Prepaid" checked />
              <span>
                <span class="payment-option__label">Pay online</span>
                <span class="payment-option__hint">Cards, UPI, netbanking &amp; wallets via Razorpay</span>
              </span>
            </label>
            <label class="payment-option">
              <input type="radio" name="paymentMethod" value="COD" />
              <span>
                <span class="payment-option__label">Cash on Delivery</span>
                <span class="payment-option__hint">Pay in cash when your order arrives</span>
              </span>
            </label>
          </div>
        </div>

        <p class="checkout-form__error" id="checkout-error" hidden></p>
        <button type="submit" class="btn btn--primary btn--lg" id="checkout-submit">Place Order</button>
      </form>
      <p class="checkout-note">
        Orders are shipped via Shiprocket. If anything goes wrong, DM us on Instagram
        <strong>@timezone_outlet</strong> or email <strong>timezoneoutlet6@gmail.com</strong> and we'll sort it out.
      </p>
    `;

    document.getElementById('checkout-form').addEventListener('submit', (e) => {
      e.preventDefault();
      placeOrder(cart, subtotal, e.target);
    });
  }

  function showError(message) {
    const el = document.getElementById('checkout-error');
    if (!el) return;
    el.textContent = message;
    el.hidden = !message;
  }

  function setSubmitting(isSubmitting, label) {
    const btn = document.getElementById('checkout-submit');
    if (!btn) return;
    btn.disabled = isSubmitting;
    btn.textContent = label || (isSubmitting ? 'Processing…' : 'Place Order');
  }

  async function postJSON(url, body) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Something went wrong.');
    return data;
  }

  function finish() {
    localStorage.removeItem('tz_cart_v1');
    root.innerHTML = `
      <div class="checkout-empty">
        <p>Your order is confirmed! We've sent it to Shiprocket for dispatch.<br/>You'll get tracking updates by SMS/email.</p>
        <a class="btn btn--primary" href="index.html">Back to Home</a>
      </div>
    `;
    const countEls = document.querySelectorAll('.nav__cart-count');
    countEls.forEach((el) => { el.textContent = '0'; el.classList.remove('is-visible'); });
  }

  async function placeOrder(cart, subtotal, form) {
    showError('');
    const customer = {
      name: form.name.value.trim(),
      email: form.email.value.trim(),
      phone: form.phone.value.trim(),
      address: form.address.value.trim(),
      city: form.city.value.trim(),
      state: form.state.value.trim(),
      pincode: form.pincode.value.trim(),
    };
    const paymentMethod = form.paymentMethod.value;
    const items = cart.map((i) => ({ id: i.id, qty: i.qty }));

    try {
      if (paymentMethod === 'COD') {
        setSubmitting(true, 'Placing order…');
        await postJSON('/api/confirm-order', { items, customer, paymentMethod });
        finish();
        return;
      }

      // Prepaid: create a Razorpay order server-side, then open Checkout.
      setSubmitting(true, 'Starting payment…');
      const order = await postJSON('/api/create-order', { items });

      if (!window.Razorpay) {
        throw new Error('Payment widget failed to load — check your connection and try again.');
      }

      setSubmitting(false);
      const rzp = new window.Razorpay({
        key: order.key_id,
        order_id: order.order_id,
        amount: order.amount,
        currency: order.currency,
        name: 'Timezone Outlet',
        description: `${cart.length} item(s)`,
        prefill: { name: customer.name, email: customer.email, contact: customer.phone },
        theme: { color: '#1b1915' },
        handler: async (response) => {
          try {
            setSubmitting(true, 'Confirming order…');
            await postJSON('/api/confirm-order', {
              items,
              customer,
              paymentMethod: 'Prepaid',
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            finish();
          } catch (err) {
            setSubmitting(false);
            showError(`Payment succeeded but we couldn't finalize the order: ${err.message} Please contact us on Instagram or email with your payment ID: ${response.razorpay_payment_id}`);
          }
        },
        modal: {
          ondismiss: () => setSubmitting(false),
        },
      });
      rzp.on('payment.failed', (resp) => {
        setSubmitting(false);
        showError(`Payment failed: ${resp.error.description || 'please try again.'}`);
      });
      rzp.open();
    } catch (err) {
      setSubmitting(false);
      showError(err.message);
    }
  }

  render();
})();
