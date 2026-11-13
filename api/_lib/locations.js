const data = require('../../data/india-locations.json');

const STATES = data.states;

function key(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z]+/g, ' ')
    .trim();
}

// Older or alternate spellings used by India Post and Google.
const ALIASES = {
  orissa: 'Odisha',
  pondicherry: 'Puducherry',
  uttaranchal: 'Uttarakhand',
  chattisgarh: 'Chhattisgarh',
  chhatisgarh: 'Chhattisgarh',
  telengana: 'Telangana',
  tamilnadu: 'Tamil Nadu',
  'nct of delhi': 'Delhi',
  'new delhi': 'Delhi',
  'andaman and nicobar': 'Andaman and Nicobar Islands',
  'andaman nicobar': 'Andaman and Nicobar Islands',
  'dadra and nagar haveli': 'Dadra and Nagar Haveli and Daman and Diu',
  'daman and diu': 'Dadra and Nagar Haveli and Daman and Diu',
  'dadra and nagar haveli and daman diu': 'Dadra and Nagar Haveli and Daman and Diu',
  'jammu kashmir': 'Jammu and Kashmir',
};

const byKey = new Map(STATES.map((s) => [key(s), s]));
Object.keys(ALIASES).forEach((alias) => byKey.set(key(alias), ALIASES[alias]));

// Returns the official state name, or null if it isn't an Indian state/UT.
function canonicalState(value) {
  return byKey.get(key(value)) || null;
}

module.exports = { STATES, canonicalState };
