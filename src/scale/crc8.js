// CRC-8/SMBUS checksum for scale frames (docs/scale_protocol.md, section 4, rule P4).
//
//   crc8(bytes)              -> number 0..255 over all the bytes
//   crc8(bytes, start, end)  -> over bytes[start] .. bytes[end - 1]

function crc8(bytes, start = 0, end = bytes.length) {
  let crc = 0x00;
  for (let i = start; i < end; i += 1) {
    crc ^= bytes[i] & 0xff;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x80 ? ((crc << 1) ^ 0x07) & 0xff : (crc << 1) & 0xff;
    }
  }
  return crc;
}

module.exports = { crc8 };
