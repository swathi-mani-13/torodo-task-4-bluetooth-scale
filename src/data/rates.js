// Buying rates for dry waste in paise per kg (synthetic, fictional). This file is complete.
// A line is paid as grams x rate / 1000, rounded half up to whole paise.

const ITEMS = [
  { code: 'NP', name: 'Newspaper', paisePerKg: 1400 },
  { code: 'CB', name: 'Cardboard', paisePerKg: 935 },
  { code: 'PET', name: 'PET bottles', paisePerKg: 1650 },
  { code: 'HDP', name: 'HDPE plastic', paisePerKg: 1150 },
  { code: 'ALU', name: 'Aluminium cans', paisePerKg: 9500 },
  { code: 'IRN', name: 'Iron scrap', paisePerKg: 2600 },
];

function itemByCode(code) {
  return ITEMS.find((i) => i.code === code) || null;
}

function lineAmountPaise(grams, paisePerKg) {
  return Math.floor((grams * paisePerKg + 500) / 1000);
}

module.exports = { ITEMS, itemByCode, lineAmountPaise };
