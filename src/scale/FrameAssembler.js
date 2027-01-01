// FrameAssembler turns Bluetooth notifications (pieces of 1 to 20 bytes) into whole frames.
// Rules P1 to P6 in docs/weighing_rules.md.

const { SYNC, MAX_PAYLOAD } = require('./constants');
const { crc8 } = require('./crc8');

class FrameAssembler {
  constructor() {
    this.buffer = new Uint8Array(0);
    this.stats = { framesOk: 0, badChecksum: 0, bytesDiscarded: 0 };
  }

  push(chunk) {
    const incoming = chunk instanceof Uint8Array ? chunk : Uint8Array.from(chunk);
    if (incoming.length > 0) {
      const joined = new Uint8Array(this.buffer.length + incoming.length);
      joined.set(this.buffer, 0);
      joined.set(incoming, this.buffer.length);
      this.buffer = joined;
    }

    const frames = [];
    for (;;) {
      // P1: Find the start (0xA5).
      const start = this.buffer.indexOf(SYNC);
      if (start < 0) {
        this.stats.bytesDiscarded += this.buffer.length;
        this.buffer = new Uint8Array(0);
        break;
      }
      if (start > 0) {
        this.stats.bytesDiscarded += start;
        this.buffer = this.buffer.slice(start);
      }

      // P2: Check LEN.
      if (this.buffer.length < 2) break;
      const len = this.buffer[1];
      if (len > MAX_PAYLOAD) {
        this.stats.bytesDiscarded += 1;
        this.buffer = this.buffer.slice(1);
        continue;
      }

      // P3: Wait for the whole frame (LEN + 5 bytes).
      const total = len + 5;
      if (this.buffer.length < total) break;

      // P4: Check CRC over LEN, TYPE, SEQ and PAYLOAD (bytes 1 .. total - 2).
      const expectedCrc = crc8(this.buffer, 1, total - 1);
      if (expectedCrc !== this.buffer[total - 1]) {
        this.stats.badChecksum += 1;
        this.stats.bytesDiscarded += 1;
        this.buffer = this.buffer.slice(1);
        continue;
      }

      // P5: Hand over the frame.
      frames.push({
        type: this.buffer[2],
        seq: this.buffer[3],
        payload: this.buffer.slice(4, total - 1),
      });
      this.stats.framesOk += 1;
      this.buffer = this.buffer.slice(total);
    }
    return frames;
  }

  // P6: Reset buffer and count remaining bytes as discarded.
  reset() {
    this.stats.bytesDiscarded += this.buffer.length;
    this.buffer = new Uint8Array(0);
  }
}

module.exports = { FrameAssembler };
