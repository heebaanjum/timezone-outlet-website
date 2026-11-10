// Loads data/products.json and renders filterable product cards.
(function () {
  const grid = document.getElementById('product-grid');
  const filters = document.getElementById('filters');
  const genderFilters = document.getElementById('gender-filters');
  if (!grid) return;

  let products = [];
  let activeBrand = 'all';
  let activeGender = 'all';

  // Read ?gender=him|her from the URL so nav links on OTHER pages (e.g.
  // product detail pages) can deep-link straight into a filtered catalogue.
  const params = new URLSearchParams(window.location.search);
  const urlGender = params.get('gender');
  if (urlGender === 'him' || urlGender === 'her') activeGender = urlGender;

  function formatPrice(item) {
    const price = `₹${Number(item.price).toLocaleString('en-IN')}`;
    if (item.mrp && item.mrp > item.price) {
      const mrp = `₹${Number(item.mrp).toLocaleString('en-IN')}`;
      return `<span class="card__price"><s class="card__mrp">${mrp}</s> ${price}</span>`;
    }
    return `<span class="card__price">${price}</span>`;
  }

  function cardHTML(item) {
    const href = `watch/${item.id}.html`;
    const soldOut = !!item.soldOut;
    return `
      <article class="card reveal${soldOut ? ' is-soldout' : ''}" data-brand="${item.brandSlug}" data-gender="${item.gender || ''}">
        <a class="card__link" href="${href}">
          <div class="card__media">
            <span class="card__badge">${item.brand}</span>
            ${soldOut ? '<span class="card__soldout">Sold Out</span>' : ''}
            <img src="${item.image}" alt="${item.name}" loading="lazy" />
          </div>
          <div class="card__body">
            <div class="card__brand">${item.brand}</div>
            <h3 class="card__name">${item.name}</h3>
            <div class="card__model">${item.model ? 'Model: ' + item.model : 'Model number coming soon'}</div>
          </div>
        </a>
        <div class="card__row">
          ${formatPrice(item)}
          <button class="card__cta" data-add-to-cart="${item.id}"${soldOut ? ' disabled' : ''}>${soldOut ? 'Sold Out' : 'Add to Cart'}</button>
        </div>
      </article>
    `;
  }

  function render() {
    const visible = products.filter((p) => {
      const brandOk = activeBrand === 'all' || p.brandSlug === activeBrand;
      const genderOk = activeGender === 'all' || p.gender === activeGender;
      return brandOk && genderOk;
    });
    if (!visible.length) {
      grid.innerHTML = '<p class="grid__empty">No watches match that filter yet — check back soon.</p>';
      return;
    }
    grid.innerHTML = visible.map(cardHTML).join('');
    window.dispatchEvent(new CustomEvent('catalogue:rendered'));
  }

  grid.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-add-to-cart]');
    if (!btn || !window.TZCart) return;
    const item = products.find((p) => p.id === btn.dataset.addToCart);
    if (item) window.TZCart.add(item, 1);
  });

  filters?.addEventListener('click', (e) => {
    const btn = e.target.closest('.filter-chip');
    if (!btn) return;
    filters.querySelectorAll('.filter-chip').forEach((c) => c.classList.remove('is-active'));
    btn.classList.add('is-active');
    activeBrand = btn.dataset.brand;
    render();
  });

  genderFilters?.addEventListener('click', (e) => {
    const btn = e.target.closest('.filter-chip');
    if (!btn) return;
    genderFilters.querySelectorAll('.filter-chip').forEach((c) => c.classList.remove('is-active'));
    btn.classList.add('is-active');
    activeGender = btn.dataset.gender;
    render();
  });

  if (urlGender) {
    genderFilters?.querySelectorAll('.filter-chip').forEach((c) => {
      c.classList.toggle('is-active', c.dataset.gender === urlGender);
    });
  }

  Promise.all([
    fetch('data/products.json').then((r) => r.json()),
    window.TZStock ? window.TZStock.load() : Promise.resolve({}),
  ])
    .then(([data, stockMap]) => {
      products = data.map((p) => ({ ...p, soldOut: stockMap[p.id] === 'sold out' }));
      render();
    })
    .catch((err) => {
      console.error('Could not load catalogue:', err);
      grid.innerHTML = '<p class="grid__empty">Catalogue is loading… if this persists, check data/products.json</p>';
    });
})();
