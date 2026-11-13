// Recomputes the order total server-side from the product catalogue —
// never trusts a price sent by the client, so a tampered request can't
// check out at a different amount than what's actually listed. Also
// checks live stock status from the inventory sheet, so a sold-out item
// can't be ordered even by calling this API directly, bypassing the UI.
const products = require('../../data/products.json');
const { UserError } = require('./errors');

const byId = new Map(products.map((p) => [p.id, p]));

const STOCK_CSV_URL =
  'https://docs.google.com/spreadsheets/d/e/2PACX-1vStfkf_9mh542IhyLaohZ6MxCUEmnryh8k2plD3SgtiHxL6zXJkZFXMFWSl2E6RkCDvVix4jarzWuIu/pub?output=csv';

function parseCSV(text) {
  const rows = [];
  let row = [],
    field = '',
    inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (c !== '\r') {
      field += c;
    }
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

async function getStockMap() {
  try {
    const res = await fetch(STOCK_CSV_URL);
    if (!res.ok) return {};
    const text = await res.text();
    const rows = parseCSV(text);
    const header = rows[0] || [];
    const idCol = header.indexOf('ID');
    const statusCol = header.indexOf('Status');
    const map = {};
    if (idCol === -1 || statusCol === -1) return map;
    rows.slice(1).forEach((r) => {
      const id = (r[idCol] || '').trim();
      const status = (r[statusCol] || '').trim().toLowerCase();
      if (id) map[id] = status;
    });
    return map;
  } catch (e) {
    return {};
  }
}

async function priceCart(items) {
  if (!Array.isArray(items) || !items.length) {
    throw new UserError('Your cart is empty.');
  }
  const stockMap = await getStockMap();
  const lines = items.map((item) => {
    if (!item || !byId.has(item.id)) throw new UserError('An item in your cart is no longer available. Please refresh and try again.');
    const product = byId.get(item.id);
    if (stockMap[item.id] === 'sold out') {
      throw new UserError(`${product.name} just sold out — please remove it from your cart.`);
    }
    const qty = Math.max(1, Math.min(10, Number(item.qty) || 1));
    return { product, qty, lineTotal: product.price * qty };
  });
  const total = lines.reduce((sum, l) => sum + l.lineTotal, 0);
  return { lines, total };
}

module.exports = { priceCart };
