// Live stock status, read from the shop's inventory Google Sheet (published
// to the web as CSV). Falls back to "everything in stock" if the sheet
// can't be reached, so a network hiccup never blocks the catalogue.
(function () {
  const SHEET_CSV_URL =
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

  function load() {
    return fetch(SHEET_CSV_URL, { cache: 'no-store' })
      .then((r) => r.text())
      .then((text) => {
        const rows = parseCSV(text);
        const header = rows[0] || [];
        const idCol = header.indexOf('ID');
        const statusCol = header.indexOf('Status');
        const map = {};
        if (idCol === -1 || statusCol === -1) return map;
        rows.slice(1).forEach((r) => {
          const id = (r[idCol] || '').trim();
          const status = (r[statusCol] || '').trim().toLowerCase();
          if (id) map[id] = status === 'sold out' ? 'sold out' : 'in stock';
        });
        return map;
      })
      .catch(() => ({}));
  }

  window.TZStock = { load };
})();
