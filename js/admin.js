// Admin dashboard: sign in, then browse and search orders and customers.
// All data comes from POST /api/admin, which requires the session cookie
// set at sign-in. Everything customer-entered is escaped before display.
(function () {
  const app = document.getElementById('admin-app');
  const logoutBtn = document.getElementById('adm-logout');
  if (!app) return;

  const state = { tab: 'orders', q: '', customerId: null };

  const esc = (s) =>
    String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
  const when = (s) =>
    s ? new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';

  const LABELS = {
    PREPAID: 'Online',
    COD: 'COD',
    PAID: 'Paid',
    UNPAID: 'Unpaid (COD)',
    PENDING: 'Payment pending',
    FAILED: 'Failed',
    PENDING_PAYMENT: 'Awaiting payment',
    CONFIRMED: 'Confirmed',
    PAYMENT_FAILED: 'Payment failed',
    CANCELLED: 'Cancelled',
    PROCESSING: 'Processing',
    SHIPPED: 'Shipped',
    OUT_FOR_DELIVERY: 'Out for delivery',
    DELIVERED: 'Delivered',
    RETURNED: 'Returned',
    NOT_STARTED: 'Not sent to Shiprocket',
    CREATING: 'Sending to Shiprocket…',
    CREATED: 'In Shiprocket',
    SENT: 'Sent',
    SKIPPED: 'Not sent',
    SENDING: 'Sending…',
  };
  const EVENT_LABELS = {
    order_confirmed: 'Confirmation',
    shipped: 'Dispatched',
    out_for_delivery: 'Out for delivery',
    delivered: 'Delivered',
  };
  const TONE = {
    PAID: 'good', CONFIRMED: 'good', DELIVERED: 'good', SENT: 'good', CREATED: 'good',
    FAILED: 'bad', PAYMENT_FAILED: 'bad', CANCELLED: 'bad', RETURNED: 'bad',
    PENDING: 'warn', PENDING_PAYMENT: 'warn', UNPAID: 'warn', SKIPPED: 'warn', NOT_STARTED: 'warn',
  };
  const badge = (value) => `<span class="adm-badge adm-badge--${TONE[value] || 'plain'}">${esc(LABELS[value] || value)}</span>`;

  class Unauthorized extends Error {}

  async function api(action, payload) {
    const res = await fetch('/api/admin', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({ action }, payload || {})),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && action !== 'login') throw new Unauthorized();
    if (!res.ok) throw new Error(data.error || 'Request failed.');
    return data;
  }

  function fail(err) {
    if (err instanceof Unauthorized) return renderLogin('');
    app.querySelector('#adm-status').textContent = err.message;
  }

  // ---------- Sign in ----------
  function renderLogin(message) {
    logoutBtn.hidden = true;
    app.innerHTML = `
      <form class="adm-login" id="adm-login">
        <h1>Admin sign in</h1>
        <label for="adm-password">Password</label>
        <input id="adm-password" type="password" autocomplete="current-password" required />
        <p class="adm-error" id="adm-login-error" ${message ? '' : 'hidden'}>${esc(message)}</p>
        <button class="adm-btn" type="submit">Sign in</button>
      </form>
    `;
    const form = document.getElementById('adm-login');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errorEl = document.getElementById('adm-login-error');
      errorEl.hidden = true;
      try {
        await api('login', { password: document.getElementById('adm-password').value });
        renderShell();
      } catch (err) {
        errorEl.textContent = err.message;
        errorEl.hidden = false;
      }
    });
    document.getElementById('adm-password').focus();
  }

  // ---------- Order card ----------
  function notificationRows(order) {
    const byKey = {};
    (order.notifications || []).forEach((n) => { byKey[n.channel + ':' + n.event] = n; });
    const cell = (channel, event) => {
      const n = byKey[channel + ':' + event];
      if (!n) return '<span class="adm-muted">—</span>';
      // Nothing to re-send on WhatsApp if the customer never opted in.
      const blocked = channel === 'whatsapp' && !order.whatsapp_opt_in;
      const canResend = !blocked && (n.status === 'FAILED' || n.status === 'SKIPPED');
      return `${badge(n.status)}${n.error ? `<span class="adm-note" title="${esc(n.error)}">${esc(n.error)}</span>` : ''}${
        canResend ? `<button class="adm-link" data-act="resend" data-id="${esc(n.id)}">Send again</button>` : ''
      }`;
    };
    return Object.keys(EVENT_LABELS)
      .map(
        (event) => `<tr>
          <td>${esc(EVENT_LABELS[event])}</td>
          <td>${cell('email', event)}</td>
          <td>${cell('whatsapp', event)}</td>
        </tr>`
      )
      .join('');
  }

  function orderCard(o, opts) {
    const items = (o.items || []).map((i) => `${esc(i.qty)} × ${esc(i.name)}`).join('<br/>');
    const address = [o.ship_address, o.ship_landmark, `${o.ship_city}, ${o.ship_state} ${o.ship_pincode}`]
      .filter(Boolean)
      .map(esc)
      .join('<br/>');
    const tracking = o.tracking_url
      ? `<a href="${esc(o.tracking_url)}" target="_blank" rel="noopener">${esc(o.awb_code)}</a>`
      : '<span class="adm-muted">Not assigned yet</span>';
    const actions = [];
    if (o.shiprocket_order_id) actions.push(`<button class="adm-btn adm-btn--small" data-act="sync" data-id="${esc(o.id)}">Refresh from Shiprocket</button>`);
    if (o.status === 'CONFIRMED' && !o.shiprocket_order_id) {
      actions.push(`<button class="adm-btn adm-btn--small" data-act="fulfil" data-id="${esc(o.id)}">Send to Shiprocket</button>`);
    }
    const customerLink =
      opts && opts.showCustomer
        ? `<button class="adm-link" data-act="customer" data-id="${esc(o.customer_id)}">${esc(o.customer_name || o.ship_name)}</button>`
        : esc(o.ship_name);

    return `
      <article class="adm-card">
        <header class="adm-card__head">
          <div>
            <strong class="adm-card__id">${esc(o.order_number)}</strong>
            <span class="adm-muted">${esc(when(o.created_at))}</span>
          </div>
          <div class="adm-card__badges">
            ${badge(o.status)} ${badge(o.payment_method)} ${badge(o.payment_status)} ${badge(o.delivery_status)}
          </div>
        </header>
        <div class="adm-card__grid">
          <div>
            <h4>Customer</h4>
            <p>${customerLink}<br/>${esc(o.ship_email)}<br/>+91 ${esc(o.ship_phone)}</p>
            <h4>Delivery address</h4>
            <p>${address}${o.address_verified ? '' : '<br/><span class="adm-note">PIN code could not be verified</span>'}</p>
          </div>
          <div>
            <h4>Items</h4>
            <p>${items}</p>
            <p><strong>${esc(inr(o.subtotal))}</strong></p>
            ${o.razorpay_payment_id ? `<p class="adm-muted">Razorpay payment: ${esc(o.razorpay_payment_id)}</p>` : ''}
            ${o.payment_error ? `<p class="adm-note">${esc(o.payment_error)}</p>` : ''}
          </div>
          <div>
            <h4>Shipment</h4>
            <p>
              ${badge(o.fulfilment_status)}<br/>
              AWB: ${tracking}<br/>
              Courier: ${o.courier_name ? esc(o.courier_name) : '<span class="adm-muted">—</span>'}<br/>
              Status: ${o.shipment_status ? esc(o.shipment_status) : '<span class="adm-muted">—</span>'}
            </p>
            ${o.fulfilment_error ? `<p class="adm-note">${esc(o.fulfilment_error)}</p>` : ''}
            <div class="adm-card__actions">${actions.join('')}</div>
          </div>
          <div>
            <h4>Notifications</h4>
            <table class="adm-notify">
              <thead><tr><th></th><th>Email</th><th>WhatsApp${o.whatsapp_opt_in ? '' : ' <span class="adm-muted">(no opt-in)</span>'}</th></tr></thead>
              <tbody>${notificationRows(o)}</tbody>
            </table>
          </div>
        </div>
      </article>
    `;
  }

  // ---------- Views ----------
  async function showOrders() {
    const data = await api('orders', { q: state.q });
    const view = document.getElementById('adm-view');
    view.innerHTML = data.orders.length
      ? data.orders.map((o) => orderCard(o, { showCustomer: true })).join('')
      : '<p class="adm-empty">No orders found.</p>';
  }

  async function showCustomers() {
    const data = await api('customers', { q: state.q });
    const view = document.getElementById('adm-view');
    if (!data.customers.length) {
      view.innerHTML = '<p class="adm-empty">No customers found.</p>';
      return;
    }
    view.innerHTML = `
      <div class="adm-table-wrap">
        <table class="adm-table">
          <thead><tr><th>Name</th><th>Email</th><th>Mobile</th><th>Orders</th><th>Confirmed value</th><th>Last order</th></tr></thead>
          <tbody>
            ${data.customers
              .map(
                (c) => `<tr>
                  <td><button class="adm-link" data-act="customer" data-id="${esc(c.id)}">${esc(c.name)}</button></td>
                  <td>${esc(c.email)}</td>
                  <td>+91 ${esc(c.phone)}</td>
                  <td>${esc(c.order_count)}</td>
                  <td>${esc(inr(c.confirmed_value))}</td>
                  <td>${esc(when(c.last_order_at))}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  async function showCustomer() {
    const data = await api('customer', { id: state.customerId });
    const c = data.customer;
    const view = document.getElementById('adm-view');
    view.innerHTML = `
      <button class="adm-link" data-act="back">← Back to customers</button>
      <section class="adm-profile">
        <h2>${esc(c.name)}</h2>
        <p>${esc(c.email)} · +91 ${esc(c.phone)} · Customer since ${esc(when(c.created_at))}</p>
        <p class="adm-muted">${data.orders.length} order(s) · WhatsApp updates: ${c.whatsapp_opt_in ? 'opted in' : 'not opted in'}</p>
      </section>
      ${data.orders.map((o) => orderCard(o, { showCustomer: false })).join('') || '<p class="adm-empty">No orders yet.</p>'}
    `;
  }

  async function refresh() {
    const status = document.getElementById('adm-status');
    status.textContent = 'Loading…';
    try {
      if (state.customerId) await showCustomer();
      else if (state.tab === 'customers') await showCustomers();
      else await showOrders();
      status.textContent = '';
    } catch (err) {
      fail(err);
    }
  }

  function renderShell() {
    logoutBtn.hidden = false;
    app.innerHTML = `
      <div class="adm-bar">
        <div class="adm-tabs" role="tablist">
          <button class="adm-tab" data-tab="orders" role="tab">Orders</button>
          <button class="adm-tab" data-tab="customers" role="tab">Customers</button>
        </div>
        <form class="adm-search" id="adm-search">
          <input id="adm-q" type="search" placeholder="Search name, email, mobile or order ID" value="${esc(state.q)}" />
          <button class="adm-btn" type="submit">Search</button>
        </form>
      </div>
      <p class="adm-status" id="adm-status" role="status"></p>
      <div id="adm-view"></div>
    `;
    const syncTabs = () =>
      app.querySelectorAll('.adm-tab').forEach((t) => t.classList.toggle('is-active', t.dataset.tab === state.tab));
    syncTabs();

    app.querySelectorAll('.adm-tab').forEach((t) =>
      t.addEventListener('click', () => {
        state.tab = t.dataset.tab;
        state.customerId = null;
        syncTabs();
        refresh();
      })
    );
    document.getElementById('adm-search').addEventListener('submit', (e) => {
      e.preventDefault();
      state.q = document.getElementById('adm-q').value.trim();
      state.customerId = null;
      refresh();
    });
    document.getElementById('adm-view').addEventListener('click', async (e) => {
      const el = e.target.closest('[data-act]');
      if (!el) return;
      const act = el.dataset.act;
      const id = el.dataset.id;
      const status = document.getElementById('adm-status');
      try {
        if (act === 'customer') {
          state.customerId = id;
          state.tab = 'customers';
          syncTabs();
        } else if (act === 'back') {
          state.customerId = null;
        } else {
          el.disabled = true;
          status.textContent = 'Working…';
          if (act === 'sync') await api('sync-shipment', { orderId: id });
          if (act === 'fulfil') await api('retry-fulfilment', { orderId: id });
          if (act === 'resend') await api('resend-notification', { notificationId: id });
        }
        await refresh();
      } catch (err) {
        el.disabled = false;
        fail(err);
      }
    });
    refresh();
  }

  logoutBtn.addEventListener('click', async () => {
    try {
      await api('logout');
    } catch (e) {
      /* signed out locally either way */
    }
    renderLogin('');
  });

  async function boot() {
    try {
      await api('session');
      renderShell();
    } catch (err) {
      renderLogin(err instanceof Unauthorized ? '' : err.message);
    }
  }

  window.TZAdmin = { boot };
  boot();
})();
