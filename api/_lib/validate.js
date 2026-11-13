const { canonicalState } = require('./locations');

function cleanText(value, max) {
  return String(value == null ? '' : value)
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

// Accepts "98765 43210", "+91 9876543210", "09876543210" and returns 10 digits.
function normalizePhone(value) {
  let digits = String(value == null ? '' : value).replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CITY_RE = /^[\p{L}][\p{L} .'()\-]*$/u;

// Returns { ok, errors: {field: message}, value: cleaned customer }.
function validateCustomer(input) {
  const src = input && typeof input === 'object' ? input : {};
  const errors = {};

  const name = cleanText(src.name, 80);
  if (name.length < 2 || !/\p{L}/u.test(name)) errors.name = 'Please enter your full name.';

  const email = cleanText(src.email, 120).toLowerCase();
  if (!EMAIL_RE.test(email)) errors.email = 'Please enter a valid email address.';

  const phone = normalizePhone(src.phone);
  if (!/^[6-9]\d{9}$/.test(phone)) errors.phone = 'Please enter a valid 10-digit Indian mobile number.';

  const address = cleanText(src.address, 200);
  if (address.length < 5) errors.address = 'Please enter your house/building and street.';

  const landmark = cleanText(src.landmark, 120);

  const city = cleanText(src.city, 60);
  if (city.length < 2 || !CITY_RE.test(city)) errors.city = 'Please choose your city.';

  const state = canonicalState(src.state);
  if (!state) errors.state = 'Please choose your state.';

  const pincode = cleanText(src.pincode, 10).replace(/\s/g, '');
  if (!/^[1-9]\d{5}$/.test(pincode)) errors.pincode = 'Please enter a valid 6-digit PIN code.';

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    value: { name, email, phone, address, landmark, city, state, pincode },
  };
}

module.exports = { validateCustomer, normalizePhone, cleanText };
