// Recomputes the order total server-side from the product catalogue —
// never trusts a price sent by the client, so a tampered request can't
// check out at a different amount than what's actually listed.
const products = require('../../data/products.json');

const byId = new Map(products.map((p) => [p.id, p]));

function priceCart(items) {
  if (!Array.isArray(items) || !items.length) {
    throw new Error('Cart is empty.');
  }
  const lines = items.map((item) => {
    const product = byId.get(item.id);
    if (!product) throw new Error(`Unknown product: ${item.id}`);
    const qty = Math.max(1, Math.min(10, Number(item.qty) || 1));
    return { product, qty, lineTotal: product.price * qty };
  });
  const total = lines.reduce((sum, l) => sum + l.lineTotal, 0);
  return { lines, total };
}

module.exports = { priceCart };
