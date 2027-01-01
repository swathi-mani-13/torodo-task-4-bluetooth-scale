// Display helpers. This file is complete.
//
//   formatKg3(4220)  -> '4.220 kg'
//   formatKg3(-40)   -> '-0.040 kg'
//   formatKg3(null)  -> '- kg'
//   formatRupees(5908)     -> 'Rs 59.08'
//   formatRupees(12345678) -> 'Rs 1,23,456.78'

function formatKg3(grams) {
  if (grams === null || grams === undefined || !Number.isInteger(grams)) return '- kg';
  const sign = grams < 0 ? '-' : '';
  const g = Math.abs(grams);
  return `${sign}${Math.floor(g / 1000)}.${String(g % 1000).padStart(3, '0')} kg`;
}

function groupIndian(n) {
  const s = String(n);
  if (s.length <= 3) return s;
  const head = s.slice(0, -3);
  const tail = s.slice(-3);
  return `${head.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${tail}`;
}

function formatRupees(paise) {
  const sign = paise < 0 ? '-' : '';
  const p = Math.abs(paise);
  return `${sign}Rs ${groupIndian(Math.floor(p / 100))}.${String(p % 100).padStart(2, '0')}`;
}

module.exports = { formatKg3, formatRupees };
