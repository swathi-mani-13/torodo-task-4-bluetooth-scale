// reconnectDelayMs(failures) says how long to wait before the next connection attempt.
// `failures` counts the lost link plus every failed attempt since then (rule U7).

const DELAYS_MS = [1000, 2000, 4000, 8000, 8000];

function reconnectDelayMs(failures) {
  if (failures <= 0) return 0;
  if (failures <= DELAYS_MS.length) return DELAYS_MS[failures - 1];
  return null;
}

module.exports = { reconnectDelayMs };
