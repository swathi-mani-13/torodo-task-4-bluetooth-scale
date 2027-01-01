// Hex helpers for tests, the replay script and the debug panel. This file is complete.

function hexToBytes(hex) {
  const clean = String(hex).replace(/[^0-9a-fA-F]/g, '');
  if (clean.length % 2 !== 0) throw new Error(`odd number of hex digits: ${hex}`);
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function bytesToHex(bytes, separator = '') {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(separator);
}

module.exports = { hexToBytes, bytesToHex };
