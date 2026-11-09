// Checkout page: renders the cart, takes shipping details, and — since
// real on-site payment isn't wired up yet (needs Razorpay/Shiprocket keys)
// — compiles everything into an order summary that's copied to the
// clipboard and ready to paste into Instagram DM, where stock & payment
// get confirmed. Swap this for a real payment call once those keys land.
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
          <label for="co-phone">Phone number</label>
          <input id="co-phone" name="phone" type="tel" required placeholder="10-digit mobile number" />
        </div>
        <div>
          <label for="co-address">Delivery address</label>
          <textarea id="co-address" name="address" rows="3" required placeholder="House/street, city, state, PIN code"></textarea>
        </div>
        <button type="submit" class="btn btn--primary btn--lg">Send Order to Instagram</button>
      </form>
      <p class="checkout-note" id="checkout-note">
        We'll copy your order summary to your clipboard and open Instagram — paste it into your DM to
        <strong>@timezone_outlet</strong> to confirm stock, payment and delivery.
      </p>
    `;

    document.getElementById('checkout-form').addEventListener('submit', (e) => {
      e.preventDefault();
      placeOrder(cart, subtotal, e.target);
    });
  }

  function placeOrder(cart, subtotal, form) {
    const name = form.name.value.trim();
    const phone = form.phone.value.trim();
    const address = form.address.value.trim();

    const lines = [
      'New Order — Timezone Outlet',
      '',
      ...cart.map((i) => `${i.qty}x ${i.name} — ${window.TZCart.formatInr(i.price)} each`),
      '',
      `Total: ${window.TZCart.formatInr(subtotal)}`,
      '',
      `Name: ${name}`,
      `Phone: ${phone}`,
      `Address: ${address}`,
      '',
      'Please confirm stock & payment details. Thank you!',
    ];
    const summary = lines.join('\n');

    const finish = () => {
      window.open(window.TZCart.INSTAGRAM_URL, '_blank', 'noopener');
      localStorage.removeItem('tz_cart_v1');
      root.innerHTML = `
        <div class="checkout-empty">
          <p>Your order summary was copied to your clipboard and Instagram just opened in a new tab.<br/>Paste it into your DM to <strong>@timezone_outlet</strong> to finish.</p>
          <a class="btn btn--primary" href="index.html">Back to Home</a>
        </div>
      `;
      const countEls = document.querySelectorAll('.nav__cart-count');
      countEls.forEach((el) => { el.textContent = '0'; el.classList.remove('is-visible'); });
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(summary).then(finish, finish);
    } else {
      finish();
    }
  }

  render();
})();
