// Checkout page. Collects delivery details (with address suggestions and
// PIN-code-driven city/state), then:
//  1. POST /api/create-order  — the server validates, saves the customer
//     and order, and either confirms it (COD) or returns a Razorpay order.
//  2. Pay online only: Razorpay Checkout, then POST /api/confirm-order,
//     where the server verifies the payment before confirming the order.
(function () {
  const root = document.getElementById('checkout-content');
  if (!root) return;

  const esc = (s) =>
    String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));

  let form = null;
  let locations = { states: [], cities: {} };
  let cityIndex = new Map(); // lower-cased city -> [{ city, state }]
  let pinInfo = null; // last successful PIN lookup: { pincode, state, district }
  let pinLookupFailed = false; // PIN service unreachable: don't block on it
  let pinRequest = 0;
  let pinPending = null;
  let suggestionsEnabled = true; // switched off if the server has no Maps key
  let suggestedCity = null; // { city, state } from the last chosen suggestion
  let sessionToken = randomId();
  let busy = false;
  let paymentReceived = false;

  function randomId() {
    const bytes = new Uint8Array(16);
    (window.crypto || window.msCrypto).getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  async function postJSON(url, body) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || 'Something went wrong. Please try again.');
      err.status = res.status;
      err.fields = data.fields || null;
      throw err;
    }
    return data;
  }

  // ---------- Combobox (shared by address suggestions and city) ----------
  function makeCombo(input, list, opts) {
    let items = [];
    let active = -1;
    let request = 0;
    let timer = null;

    function close() {
      list.hidden = true;
      list.innerHTML = '';
      items = [];
      active = -1;
      input.setAttribute('aria-expanded', 'false');
    }
    function open(next) {
      items = next;
      active = -1;
      if (!items.length) return close();
      list.innerHTML =
        items.map((it, i) => `<li role="option" class="combo__option" data-index="${i}">${opts.render(it)}</li>`).join('') +
        (opts.footer || '');
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
    }
    function highlight(i) {
      active = i;
      list.querySelectorAll('.combo__option').forEach((el, idx) => el.classList.toggle('is-active', idx === i));
    }
    function choose(i) {
      const item = items[i];
      if (!item) return;
      close();
      opts.onSelect(item);
    }
    async function refresh() {
      const q = input.value.trim();
      if (q.length < opts.minChars) return close();
      const id = ++request;
      let result = [];
      try {
        result = (await opts.source(q)) || [];
      } catch (e) {
        result = [];
      }
      if (id !== request || document.activeElement !== input) return;
      open(result);
    }

    input.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(refresh, opts.delay || 0);
    });
    if (opts.openOnFocus) input.addEventListener('focus', refresh);
    input.addEventListener('keydown', (e) => {
      if (list.hidden) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        highlight((active + 1) % items.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        highlight((active - 1 + items.length) % items.length);
      } else if (e.key === 'Enter' && active >= 0) {
        e.preventDefault();
        choose(active);
      } else if (e.key === 'Escape') {
        close();
      }
    });
    // mousedown (not click) so the choice lands before the input loses focus.
    list.addEventListener('mousedown', (e) => {
      const option = e.target.closest('.combo__option');
      if (!option) return;
      e.preventDefault();
      choose(Number(option.dataset.index));
    });
    input.addEventListener('blur', () => setTimeout(close, 150));
  }

  // ---------- Field errors and hints ----------
  function setError(field, message) {
    const el = root.querySelector(`[data-error-for="${field}"]`);
    if (el) {
      el.textContent = message || '';
      el.hidden = !message;
    }
    const input = form && form.elements[field];
    if (input && input.classList) input.classList.toggle('is-invalid', !!message);
  }
  function clearErrors() {
    root.querySelectorAll('[data-error-for]').forEach((el) => setError(el.dataset.errorFor, ''));
  }
  function showError(message) {
    const el = document.getElementById('checkout-error');
    if (!el) return;
    el.textContent = message || '';
    el.hidden = !message;
  }
  function setPinHint(message) {
    const el = document.getElementById('pin-hint');
    if (!el) return;
    el.textContent = message || '';
    el.hidden = !message;
  }
  function setSubmitting(isSubmitting, label) {
    busy = isSubmitting;
    const btn = document.getElementById('checkout-submit');
    if (!btn) return;
    btn.disabled = isSubmitting;
    btn.textContent = label || (isSubmitting ? 'Processing…' : 'Place Order');
  }

  // ---------- City / state / PIN consistency ----------
  function setState(state) {
    if (!Array.from(form.state.options).some((o) => o.value === state)) {
      form.state.add(new Option(state, state));
    }
    form.state.value = state;
  }

  function cityAllowed(city, state) {
    const lower = city.trim().toLowerCase();
    if (!lower) return false;
    const known = cityIndex.get(lower);
    if (known && known.some((e) => e.state === state)) return true;
    if (pinInfo && pinInfo.state === state && pinInfo.district.toLowerCase() === lower) return true;
    if (suggestedCity && suggestedCity.state === state && suggestedCity.city.toLowerCase() === lower) return true;
    // No way to check right now (PIN service down): don't block the order.
    return pinLookupFailed && !known;
  }

  function citySource(q) {
    const lower = q.toLowerCase();
    const out = [];
    const seen = new Set();
    const push = (city, state) => {
      const k = city.toLowerCase() + '|' + state;
      if (seen.has(k)) return;
      seen.add(k);
      out.push({ city, state });
    };
    if (pinInfo && pinInfo.district && pinInfo.state && pinInfo.district.toLowerCase().includes(lower)) {
      push(pinInfo.district, pinInfo.state);
    }
    if (suggestedCity && suggestedCity.city.toLowerCase().includes(lower)) push(suggestedCity.city, suggestedCity.state);
    if (lower) {
      const starts = [];
      const contains = [];
      cityIndex.forEach((entries, key) => {
        if (key.startsWith(lower)) starts.push(...entries);
        else if (key.includes(lower)) contains.push(...entries);
      });
      starts.concat(contains).forEach((e) => push(e.city, e.state));
    }
    return out.slice(0, 8);
  }

  async function lookupPin() {
    const pin = form.pincode.value.trim();
    const id = ++pinRequest;
    pinInfo = null;
    if (!/^[1-9]\d{5}$/.test(pin)) {
      setPinHint('');
      return;
    }
    setPinHint('Checking PIN code…');
    let status = 0;
    let data = null;
    try {
      const res = await fetch('/api/address', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'pincode', pincode: pin }),
      });
      status = res.status;
      data = await res.json().catch(() => null);
    } catch (e) {
      status = 0;
    }
    if (id !== pinRequest) return;

    if (status === 200 && data && data.status === 'ok' && data.state) {
      pinLookupFailed = false;
      pinInfo = { pincode: pin, state: data.state, district: data.district || '' };
      setState(data.state);
      const current = form.city.value.trim();
      if (pinInfo.district && (!current || !cityAllowed(current, data.state))) form.city.value = pinInfo.district;
      setPinHint(`${pinInfo.district ? pinInfo.district + ', ' : ''}${data.state}`);
      setError('pincode', '');
      setError('state', '');
      setError('city', '');
    } else if (status === 200 && data && data.status === 'not_found') {
      pinLookupFailed = false;
      setPinHint('');
      setError('pincode', 'We could not find this PIN code. Please check it.');
    } else {
      pinLookupFailed = true;
      setPinHint('');
    }
  }

  // ---------- Address suggestions ----------
  async function suggestAddress(q) {
    if (!suggestionsEnabled) return [];
    const res = await fetch('/api/address', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'suggest', q, session: sessionToken }),
    });
    if (res.status === 501 || res.status === 404 || res.status === 405) {
      suggestionsEnabled = false; // not set up on the server: plain typing only
      return [];
    }
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    return data.suggestions || [];
  }

  async function applySuggestion(item) {
    let address = null;
    try {
      const data = await postJSON('/api/address', { action: 'details', id: item.id, session: sessionToken });
      address = data.address;
    } catch (e) {
      address = null;
    }
    sessionToken = randomId();
    if (!address) return; // keep what the customer typed

    form.address.value = address.line || item.main;
    setError('address', '');
    if (address.city && address.state) {
      suggestedCity = { city: address.city, state: address.state };
      form.city.value = address.city;
      setState(address.state);
      setError('city', '');
      setError('state', '');
    }
    if (address.pincode) {
      form.pincode.value = address.pincode;
      pinPending = lookupPin();
      await pinPending;
    }
    form.landmark.focus();
  }

  // ---------- Validation ----------
  function readCustomer() {
    let phone = form.phone.value.replace(/\D/g, '');
    if (phone.length === 12 && phone.startsWith('91')) phone = phone.slice(2);
    if (phone.length === 11 && phone.startsWith('0')) phone = phone.slice(1);
    return {
      name: form.name.value.trim(),
      email: form.email.value.trim(),
      phone,
      address: form.address.value.trim(),
      landmark: form.landmark.value.trim(),
      city: form.city.value.trim(),
      state: form.state.value,
      pincode: form.pincode.value.trim(),
    };
  }

  function validate(customer) {
    const errors = {};
    if (customer.name.length < 2) errors.name = 'Please enter your full name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(customer.email)) errors.email = 'Please enter a valid email address.';
    if (!/^[6-9]\d{9}$/.test(customer.phone)) errors.phone = 'Please enter a valid 10-digit mobile number.';
    if (customer.address.length < 5) errors.address = 'Please enter your house/building and street.';
    if (!/^[1-9]\d{5}$/.test(customer.pincode)) errors.pincode = 'Please enter a valid 6-digit PIN code.';
    if (!customer.state) errors.state = 'Please choose your state.';
    else if (pinInfo && pinInfo.pincode === customer.pincode && pinInfo.state !== customer.state) {
      errors.state = `PIN code ${customer.pincode} is in ${pinInfo.state}.`;
    }
    if (!customer.city) errors.city = 'Please choose your city.';
    else if (customer.state && !errors.state && !cityAllowed(customer.city, customer.state)) {
      errors.city = pinInfo
        ? 'Please choose your city from the list.'
        : 'Please choose your city from the list, or enter your PIN code to find it.';
    }
    return errors;
  }

  function showFieldErrors(errors) {
    clearErrors();
    const order = ['name', 'email', 'phone', 'address', 'landmark', 'pincode', 'city', 'state'];
    let first = null;
    order.forEach((field) => {
      if (!errors[field]) return;
      setError(field, errors[field]);
      if (!first) first = field;
    });
    if (first && form.elements[first] && form.elements[first].focus) form.elements[first].focus();
    return !!first;
  }

  // The same details submitted twice (double click, retry after a failed
  // payment) must reuse the same order, so the key changes only when the
  // cart or the details change.
  function checkoutKey(payload) {
    let base = null;
    try {
      base = sessionStorage.getItem('tz_checkout_key');
      if (!base) {
        base = randomId();
        sessionStorage.setItem('tz_checkout_key', base);
      }
    } catch (e) {
      base = base || randomId();
    }
    const text = JSON.stringify([payload.items, payload.customer, payload.paymentMethod, payload.whatsappOptIn]);
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return base + '-' + (hash >>> 0).toString(16);
  }

  // ---------- Finishing ----------
  function clearCart() {
    try {
      localStorage.removeItem('tz_cart_v1');
      sessionStorage.removeItem('tz_checkout_key');
    } catch (e) {
      /* storage unavailable */
    }
    document.querySelectorAll('.nav__cart-count').forEach((el) => {
      el.textContent = '0';
      el.classList.remove('is-visible');
    });
  }

  function finish(orderNumber, paymentMethod) {
    clearCart();
    const payLine =
      paymentMethod === 'COD'
        ? 'Please keep the amount ready in cash when your order arrives.'
        : 'Your payment was received.';
    root.innerHTML = `
      <div class="checkout-empty checkout-done">
        <h3>Thank you — your order is confirmed.</h3>
        <p class="checkout-done__id">Order ID: <strong>${esc(orderNumber)}</strong></p>
        <p>${payLine} We'll share tracking details as soon as your watch is dispatched.</p>
        <a class="btn btn--primary" href="index.html">Back to Home</a>
      </div>
    `;
    window.scrollTo(0, 0);
  }

  function finishUnconfirmed(orderNumber, paymentId) {
    clearCart();
    root.innerHTML = `
      <div class="checkout-empty checkout-done">
        <h3>We received your payment.</h3>
        <p class="checkout-done__id">Order ID: <strong>${esc(orderNumber)}</strong></p>
        <p>We couldn't confirm it on this screen, but your order and payment are saved and will be confirmed shortly.
        If you don't hear from us within 30 minutes, contact us on Instagram <strong>@timezone_outlet</strong> or
        <strong>timezoneoutlet6@gmail.com</strong> with payment ID <strong>${esc(paymentId)}</strong>.</p>
        <a class="btn btn--primary" href="index.html">Back to Home</a>
      </div>
    `;
    window.scrollTo(0, 0);
  }

  async function confirmPayment(response, orderNumber) {
    setSubmitting(true, 'Confirming payment…');
    const body = {
      razorpay_order_id: response.razorpay_order_id,
      razorpay_payment_id: response.razorpay_payment_id,
      razorpay_signature: response.razorpay_signature,
    };
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const out = await postJSON('/api/confirm-order', body);
        finish(out.orderNumber || orderNumber, 'PREPAID');
        return;
      } catch (err) {
        // A definite rejection won't change on retry; a network or server
        // hiccup might.
        if (err.status && err.status >= 400 && err.status < 500) break;
        await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
      }
    }
    finishUnconfirmed(orderNumber, response.razorpay_payment_id);
  }

  function openRazorpay(created, customer, itemCount) {
    if (!window.Razorpay) {
      setSubmitting(false);
      showError('The payment window could not load. Please check your connection and try again.');
      return;
    }
    const rzp = new window.Razorpay({
      key: created.razorpay.key_id,
      order_id: created.razorpay.order_id,
      amount: created.razorpay.amount,
      currency: created.razorpay.currency,
      name: 'Timezone Outlet',
      description: `Order ${created.orderNumber} · ${itemCount} item(s)`,
      prefill: { name: customer.name, email: customer.email, contact: customer.phone },
      theme: { color: '#1b1915' },
      handler: (response) => {
        paymentReceived = true;
        confirmPayment(response, created.orderNumber);
      },
      modal: {
        ondismiss: () => {
          if (paymentReceived) return;
          setSubmitting(false);
          showError('Payment was not completed. Your details are saved — press Place Order to try again, or choose Cash on Delivery.');
        },
      },
    });
    rzp.on('payment.failed', (resp) => {
      const reason = resp && resp.error && resp.error.description ? resp.error.description : 'Please try again.';
      showError(`Payment failed: ${reason}`);
    });
    rzp.open();
  }

  async function placeOrder() {
    if (busy) return;
    busy = true; // claimed before the first await, so a double click can't start two orders
    showError('');
    if (pinPending) await pinPending;
    if (!pinInfo && !pinLookupFailed && /^[1-9]\d{5}$/.test(form.pincode.value.trim())) await lookupPin();

    const customer = readCustomer();
    if (showFieldErrors(validate(customer))) {
      busy = false;
      return;
    }

    const cart = window.TZCart ? window.TZCart.get() : [];
    if (!cart.length) {
      busy = false;
      render();
      return;
    }
    const payload = {
      items: cart.map((i) => ({ id: i.id, qty: i.qty })),
      customer,
      paymentMethod: form.paymentMethod.value,
      whatsappOptIn: form.whatsappOptIn.checked,
    };
    payload.idempotencyKey = checkoutKey(payload);

    setSubmitting(true, payload.paymentMethod === 'COD' ? 'Placing order…' : 'Starting payment…');
    let created;
    try {
      created = await postJSON('/api/create-order', payload);
    } catch (err) {
      setSubmitting(false);
      if (err.fields) showFieldErrors(err.fields);
      showError(err.message);
      return;
    }

    if (created.status === 'CONFIRMED') {
      finish(created.orderNumber, created.paymentMethod);
      return;
    }
    openRazorpay(created, customer, cart.length);
  }

  // ---------- Rendering ----------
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
          <img src="${esc(item.image)}" alt="${esc(item.name)}" />
          <div class="checkout-item__info">
            <strong>${esc(item.name)}</strong>
            <span>${esc(item.qty)} &times; ${window.TZCart.formatInr(item.price)}</span>
          </div>
          <div>${window.TZCart.formatInr(item.qty * item.price)}</div>
        </div>
      `
      )
      .join('');

    const stateOptions = locations.states.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('');

    root.innerHTML = `
      <div class="checkout-items">${itemsHTML}</div>
      <div class="checkout-total"><span>Total</span><span>${window.TZCart.formatInr(subtotal)}</span></div>

      <form class="checkout-form" id="checkout-form" novalidate>
        <div>
          <label for="co-name">Full name</label>
          <input id="co-name" name="name" autocomplete="name" maxlength="80" placeholder="Your name" />
          <p class="field-error" data-error-for="name" hidden></p>
        </div>
        <div>
          <label for="co-email">Email address</label>
          <input id="co-email" name="email" type="email" autocomplete="email" maxlength="120" placeholder="you@example.com" />
          <p class="field-error" data-error-for="email" hidden></p>
        </div>
        <div>
          <label for="co-phone">Mobile number</label>
          <div class="input-prefix">
            <span>+91</span>
            <input id="co-phone" name="phone" type="tel" inputmode="numeric" autocomplete="tel-national" maxlength="14" placeholder="10-digit mobile number" />
          </div>
          <p class="field-error" data-error-for="phone" hidden></p>
        </div>
        <div>
          <label for="co-address">Delivery address</label>
          <div class="combo">
            <input id="co-address" name="address" autocomplete="off" maxlength="200" placeholder="House no., building, street, area"
                   role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="address-suggestions" />
            <ul class="combo__list" id="address-suggestions" role="listbox" hidden></ul>
          </div>
          <p class="field-error" data-error-for="address" hidden></p>
        </div>
        <div>
          <label for="co-landmark">Apartment, flat, floor or landmark <span class="optional">(optional)</span></label>
          <input id="co-landmark" name="landmark" autocomplete="address-line2" maxlength="120" placeholder="Flat 203, 2nd floor, near…" />
        </div>
        <div class="checkout-form__row">
          <div>
            <label for="co-pincode">PIN code</label>
            <input id="co-pincode" name="pincode" inputmode="numeric" autocomplete="postal-code" maxlength="6" placeholder="6-digit PIN" />
            <p class="field-hint" id="pin-hint" hidden></p>
            <p class="field-error" data-error-for="pincode" hidden></p>
          </div>
          <div>
            <label for="co-city">City</label>
            <div class="combo">
              <input id="co-city" name="city" autocomplete="off" maxlength="60" placeholder="Search city"
                     role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="city-suggestions" />
              <ul class="combo__list" id="city-suggestions" role="listbox" hidden></ul>
            </div>
            <p class="field-error" data-error-for="city" hidden></p>
          </div>
          <div>
            <label for="co-state">State</label>
            <select id="co-state" name="state" autocomplete="address-level1">
              <option value="">Select state</option>
              ${stateOptions}
            </select>
            <p class="field-error" data-error-for="state" hidden></p>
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

        <label class="checkout-consent">
          <input type="checkbox" name="whatsappOptIn" />
          <span>Send me order and delivery updates on WhatsApp at this mobile number.</span>
        </label>

        <p class="checkout-form__error" id="checkout-error" hidden></p>
        <button type="submit" class="btn btn--primary btn--lg" id="checkout-submit">Place Order</button>
      </form>
      <p class="checkout-note">
        Need help? Message us on Instagram <strong>@timezone_outlet</strong> or email
        <strong>timezoneoutlet6@gmail.com</strong>.
      </p>
    `;

    form = document.getElementById('checkout-form');

    makeCombo(form.address, document.getElementById('address-suggestions'), {
      minChars: 4,
      delay: 350,
      source: suggestAddress,
      render: (s) =>
        `<span class="combo__main">${esc(s.main)}</span><span class="combo__secondary">${esc(s.secondary)}</span>`,
      footer: '<li class="combo__footer" aria-hidden="true">Suggestions by Google</li>',
      onSelect: applySuggestion,
    });

    makeCombo(form.city, document.getElementById('city-suggestions'), {
      minChars: 0,
      openOnFocus: true,
      source: citySource,
      render: (c) => `<span class="combo__main">${esc(c.city)}</span><span class="combo__secondary">${esc(c.state)}</span>`,
      onSelect: (c) => {
        form.city.value = c.city;
        setState(c.state);
        setError('city', '');
        setError('state', '');
      },
    });

    form.pincode.addEventListener('input', () => {
      form.pincode.value = form.pincode.value.replace(/\D/g, '').slice(0, 6);
      setError('pincode', '');
      if (form.pincode.value.length === 6) pinPending = lookupPin();
      else {
        pinRequest++;
        pinInfo = null;
        setPinHint('');
      }
    });
    form.phone.addEventListener('input', () => setError('phone', ''));
    ['name', 'email', 'address', 'city'].forEach((field) => {
      form.elements[field].addEventListener('input', () => setError(field, ''));
    });
    form.state.addEventListener('change', () => setError('state', ''));

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      placeOrder();
    });
  }

  fetch('data/india-locations.json')
    .then((r) => r.json())
    .then((data) => {
      locations = data;
      cityIndex = new Map();
      Object.keys(data.cities).forEach((state) => {
        data.cities[state].forEach((city) => {
          const key = city.toLowerCase();
          if (!cityIndex.has(key)) cityIndex.set(key, []);
          cityIndex.get(key).push({ city, state });
        });
      });
    })
    .catch(() => {
      /* the form still renders; city/state then rely on the PIN lookup */
    })
    .then(render);
})();
