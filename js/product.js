// Product detail page: gallery thumbnail switching, quantity stepper,
// add-to-cart. Reads the product's own data from the embedded JSON script
// tag the generator writes into each page.
(function () {
  const dataEl = document.getElementById('product-data');
  if (!dataEl) return;
  const product = JSON.parse(dataEl.textContent);

  const mainImg = document.getElementById('gallery-main-img');
  const thumbs = document.querySelectorAll('.product-gallery__thumbs button');
  thumbs.forEach((btn) => {
    btn.addEventListener('click', () => {
      thumbs.forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      mainImg.src = btn.dataset.full;
    });
  });

  let qty = 1;
  const qtyEl = document.getElementById('qty-value');
  document.getElementById('qty-dec')?.addEventListener('click', () => {
    qty = Math.max(1, qty - 1);
    if (qtyEl) qtyEl.textContent = qty;
  });
  document.getElementById('qty-inc')?.addEventListener('click', () => {
    qty = Math.min(10, qty + 1);
    if (qtyEl) qtyEl.textContent = qty;
  });

  document.getElementById('add-to-cart-btn')?.addEventListener('click', () => {
    if (window.TZCart) window.TZCart.add(product, qty);
  });
})();
