// Cart engine: localStorage-backed cart + the slide-in drawer, shared by
// every page (home, catalogue cards, product detail pages). The drawer DOM
// is injected here rather than duplicated in every HTML file.
(function () {
  const STORAGE_KEY = 'tz_cart_v1';
  const INSTAGRAM_URL = 'https://instagram.com/timezone_outlet';

  function getCart() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  function saveCart(cart) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cart));
    } catch (e) {
      /* storage unavailable (private mode etc) — cart just won't persist */
    }
    renderCart();
  }

  // The cart drawer can render on pages at different depths (site root,
  // /watch/<id>.html, checkout.html) — store image paths root-absolute so
  // they resolve correctly no matter which page is showing the drawer.
  function rootAbsolute(path) {
    if (!path || path.startsWith('/') || /^https?:\/\//.test(path)) return path;
    return '/' + path;
  }

  function addToCart(item, qty) {
    qty = qty || 1;
    const cart = getCart();
    const existing = cart.find((c) => c.id === item.id);
    if (existing) {
      existing.qty += qty;
    } else {
      cart.push({
        id: item.id,
        name: item.name,
        brand: item.brand,
        model: item.model,
        price: item.price,
        mrp: item.mrp,
        image: rootAbsolute(item.image),
        qty: qty,
      });
    }
    saveCart(cart);
    openCart();
  }

  function setQty(id, qty) {
    let cart = getCart();
    if (qty <= 0) {
      cart = cart.filter((c) => c.id !== id);
    } else {
      const item = cart.find((c) => c.id === id);
      if (item) item.qty = qty;
    }
    saveCart(cart);
  }

  function removeFromCart(id) {
    saveCart(getCart().filter((c) => c.id !== id));
  }

  function cartCount() {
    return getCart().reduce((sum, c) => sum + c.qty, 0);
  }

  function cartSubtotal() {
    return getCart().reduce((sum, c) => sum + c.qty * c.price, 0);
  }

  function formatInr(n) {
    return '₹' + Number(n).toLocaleString('en-IN');
  }

  // ---- Drawer DOM (injected once) ----
  function injectDrawer() {
    if (document.getElementById('cart-drawer')) return;
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="cart-overlay" id="cart-overlay"></div>
      <aside class="cart-drawer" id="cart-drawer" aria-hidden="true">
        <div class="cart-drawer__head">
          <h3>Your Cart</h3>
          <button class="cart-drawer__close" id="cart-close-btn" aria-label="Close cart">&times;</button>
        </div>
        <div class="cart-drawer__items" id="cart-items"></div>
        <div class="cart-drawer__footer">
          <div class="cart-drawer__subtotal">
            <span>Subtotal</span>
            <strong id="cart-subtotal">₹0</strong>
          </div>
          <a href="/checkout.html" class="btn btn--primary btn--lg cart-drawer__checkout" id="cart-checkout-btn">Checkout</a>
        </div>
      </aside>
    `;
    document.body.appendChild(wrap);

    document.getElementById('cart-overlay').addEventListener('click', closeCart);
    document.getElementById('cart-close-btn').addEventListener('click', closeCart);
    document.getElementById('cart-items').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const id = btn.closest('.cart-item').dataset.id;
      const cart = getCart();
      const item = cart.find((c) => c.id === id);
      if (!item) return;
      if (btn.dataset.action === 'inc') setQty(id, item.qty + 1);
      if (btn.dataset.action === 'dec') setQty(id, item.qty - 1);
      if (btn.dataset.action === 'remove') removeFromCart(id);
    });
  }

  function cartItemHTML(item) {
    return `
      <div class="cart-item" data-id="${item.id}">
        <img src="${item.image}" alt="${item.name}" />
        <div class="cart-item__info">
          <div class="cart-item__name">${item.name}</div>
          <div class="cart-item__price">${formatInr(item.price)}</div>
          <div class="cart-item__qty">
            <button class="cart-item__qty-btn" data-action="dec" aria-label="Decrease quantity">−</button>
            <span>${item.qty}</span>
            <button class="cart-item__qty-btn" data-action="inc" aria-label="Increase quantity">+</button>
          </div>
        </div>
        <button class="cart-item__remove" data-action="remove" aria-label="Remove item">&times;</button>
      </div>
    `;
  }

  function renderCart() {
    const countEls = document.querySelectorAll('.nav__cart-count');
    const count = cartCount();
    countEls.forEach((el) => {
      el.textContent = count;
      el.classList.toggle('is-visible', count > 0);
    });

    const itemsEl = document.getElementById('cart-items');
    if (!itemsEl) return;
    const cart = getCart();
    itemsEl.innerHTML = cart.length
      ? cart.map(cartItemHTML).join('')
      : '<p class="cart-drawer__empty">Your cart is empty. Browse the catalogue to add watches.</p>';

    const subtotalEl = document.getElementById('cart-subtotal');
    if (subtotalEl) subtotalEl.textContent = formatInr(cartSubtotal());
  }

  function openCart() {
    injectDrawer();
    renderCart();
    document.getElementById('cart-drawer').classList.add('is-open');
    document.getElementById('cart-overlay').classList.add('is-open');
    document.getElementById('cart-drawer').setAttribute('aria-hidden', 'false');
    document.body.classList.add('cart-open');
  }

  function closeCart() {
    const drawer = document.getElementById('cart-drawer');
    const overlay = document.getElementById('cart-overlay');
    if (drawer) drawer.classList.remove('is-open');
    if (overlay) overlay.classList.remove('is-open');
    if (drawer) drawer.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('cart-open');
  }

  // Expose a small API other scripts (catalogue.js, product pages) use.
  window.TZCart = {
    add: addToCart,
    remove: removeFromCart,
    setQty,
    get: getCart,
    count: cartCount,
    subtotal: cartSubtotal,
    formatInr,
    open: openCart,
    close: closeCart,
    INSTAGRAM_URL,
  };

  document.addEventListener('DOMContentLoaded', () => {
    injectDrawer();
    renderCart();
    const btn = document.getElementById('nav-cart-btn');
    if (btn) btn.addEventListener('click', openCart);
  });
})();
