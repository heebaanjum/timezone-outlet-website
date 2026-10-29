// Loads data/products.json and renders filterable product cards.
(function () {
  const grid = document.getElementById('product-grid');
  const filters = document.getElementById('filters');
  if (!grid) return;

  let products = [];
  let activeBrand = 'all';

  function formatPrice(p) {
    if (p === null || p === undefined) {
      return '<span class="card__price is-tbd">DM for price</span>';
    }
    return `<span class="card__price">₹${Number(p).toLocaleString('en-IN')}</span>`;
  }

  function cardHTML(item) {
    return `
      <article class="card reveal" data-brand="${item.brandSlug}">
        <div class="card__media">
          <span class="card__badge">${item.brand}</span>
          <img src="${item.image}" alt="${item.name}" loading="lazy" />
        </div>
        <div class="card__body">
          <div class="card__brand">${item.brand}</div>
          <h3 class="card__name">${item.name}</h3>
          <div class="card__model">${item.model ? 'Model: ' + item.model : 'Model number coming soon'}</div>
          <div class="card__row">
            ${formatPrice(item.price)}
            <a class="card__cta" href="https://instagram.com/timezone_outlet" target="_blank" rel="noopener">Ask</a>
          </div>
        </div>
      </article>
    `;
  }

  function render() {
    const visible = activeBrand === 'all' ? products : products.filter((p) => p.brandSlug === activeBrand);
    if (!visible.length) {
      grid.innerHTML = '<p class="grid__empty">No watches in this brand yet — check back soon.</p>';
      return;
    }
    grid.innerHTML = visible.map(cardHTML).join('');
    window.dispatchEvent(new CustomEvent('catalogue:rendered'));
  }

  filters?.addEventListener('click', (e) => {
    const btn = e.target.closest('.filter-chip');
    if (!btn) return;
    filters.querySelectorAll('.filter-chip').forEach((c) => c.classList.remove('is-active'));
    btn.classList.add('is-active');
    activeBrand = btn.dataset.brand;
    render();
  });

  fetch('data/products.json')
    .then((r) => r.json())
    .then((data) => {
      products = data;
      render();
    })
    .catch((err) => {
      console.error('Could not load catalogue:', err);
      grid.innerHTML = '<p class="grid__empty">Catalogue is loading… if this persists, check data/products.json</p>';
    });
})();
