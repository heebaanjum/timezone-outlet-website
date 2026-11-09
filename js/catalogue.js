// Loads data/products.json and renders filterable product cards.
(function () {
  const grid = document.getElementById('product-grid');
  const filters = document.getElementById('filters');
  const genderFilters = document.getElementById('gender-filters');
  if (!grid) return;

  let products = [];
  let activeBrand = 'all';
  let activeGender = 'all';

  function formatPrice(item) {
    const price = `₹${Number(item.price).toLocaleString('en-IN')}`;
    if (item.mrp && item.mrp > item.price) {
      const mrp = `₹${Number(item.mrp).toLocaleString('en-IN')}`;
      return `<span class="card__price"><s class="card__mrp">${mrp}</s> ${price}</span>`;
    }
    return `<span class="card__price">${price}</span>`;
  }

  function cardHTML(item) {
    return `
      <article class="card reveal" data-brand="${item.brandSlug}" data-gender="${item.gender || ''}">
        <div class="card__media">
          <span class="card__badge">${item.brand}</span>
          <img src="${item.image}" alt="${item.name}" loading="lazy" />
        </div>
        <div class="card__body">
          <div class="card__brand">${item.brand}</div>
          <h3 class="card__name">${item.name}</h3>
          <div class="card__model">${item.model ? 'Model: ' + item.model : 'Model number coming soon'}</div>
          <div class="card__row">
            ${formatPrice(item)}
            <a class="card__cta" href="https://instagram.com/timezone_outlet" target="_blank" rel="noopener">Ask</a>
          </div>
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

  // Nav "Him"/"Her" links set the gender filter too, not just scroll.
  document.querySelectorAll('[data-gender]').forEach((el) => {
    if (el.closest('#gender-filters')) return; // the chips themselves, handled above
    el.addEventListener('click', () => {
      const gender = el.dataset.gender;
      activeGender = gender;
      genderFilters?.querySelectorAll('.filter-chip').forEach((c) => {
        c.classList.toggle('is-active', c.dataset.gender === gender);
      });
      render();
    });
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
