// toGrams(value, lb) turns the value from a WEIGHT frame into whole grams (rule M3).
//
//   toGrams(4220, false) -> 4220     the scale is in kg mode: the value is already grams
//   toGrams(926, true)   -> 4200     lb mode: the value is in hundredths of a pound

function toGrams(value, lb) {
  if (!lb) return value;
  const absGrams = Math.floor((Math.abs(value) * 45359237 + 5000000) / 10000000);
  if (absGrams === 0) return 0;
  return value < 0 ? -absGrams : absGrams;
}

module.exports = { toGrams };
