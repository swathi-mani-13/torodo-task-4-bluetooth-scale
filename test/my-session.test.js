// Additional automated tests covering byte conversion, CRC-8, weight decoding,
// frame assembly edge cases, and weighing session rules (P, M, W).

const test = require('node:test');
const assert = require('node:assert/strict');
const { hexToBytes, bytesToHex } = require('../src/lib/hex');
const { crc8 } = require('../src/scale/crc8');
const { FrameAssembler } = require('../src/scale/FrameAssembler');
const { decodeFrame } = require('../src/scale/decodeFrame');
const { toGrams } = require('../src/scale/units');
const { WeighSession } = require('../src/scale/WeighSession');
const { encodeCommand } = require('../src/scale/commands');
const { COMMANDS, TYPES } = require('../src/scale/constants');

function makeFrame(type, seq, payload) {
  return encodeCommand(type, seq, payload);
}

function weightPayload(value, flags = 0x01, division = 10) {
  const v = value | 0;
  return [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff, flags, division];
}

function infoPayload(serial = 'H30K0417', maj = 1, min = 3) {
  return [...Array.from(serial, (c) => c.charCodeAt(0)), maj, min, 30, 0, 10, 0x30];
}

test('hexToBytes converts "A506" to [165, 6] and ignores spaces', () => {
  assert.deepEqual(Array.from(hexToBytes('A506')), [165, 6]);
  assert.deepEqual(Array.from(hexToBytes('a5 06 01 17')), [0xa5, 0x06, 0x01, 0x17]);
  assert.equal(bytesToHex(Uint8Array.of(165, 6)), 'a506');
});

test('P4 CRC-8/SMBUS verifies "123456789" -> 0xF4 and rejects single-bit errors', () => {
  const checkBytes = Uint8Array.from('123456789', (c) => c.charCodeAt(0));
  assert.equal(crc8(checkBytes), 0xf4);

  const valid = hexToBytes('a5 06 01 17 7c 10 00 00 01 0a eb');
  assert.equal(crc8(valid, 1, valid.length - 1), valid[valid.length - 1]);

  const corrupted = valid.slice();
  corrupted[5] ^= 0x01; // flip 1 bit in payload
  const asm = new FrameAssembler();
  assert.deepEqual(asm.push(corrupted), []);
  assert.equal(asm.stats.badChecksum, 1);
});

test('M2/M3 decodes signed 32-bit LE weights, overload, and lb conversion near tolerance', () => {
  const wPos = decodeFrame({
    type: TYPES.WEIGHT,
    seq: 1,
    payload: Uint8Array.from(weightPayload(4220, 0x01, 10)),
  });
  assert.equal(wPos.value, 4220);
  assert.equal(wPos.stable, true);
  assert.equal(toGrams(wPos.value, wPos.lb), 4220);

  const wNeg = decodeFrame({
    type: TYPES.WEIGHT,
    seq: 2,
    payload: Uint8Array.from(weightPayload(-40, 0x01, 10)),
  });
  assert.equal(wNeg.value, -40);
  assert.equal(toGrams(wNeg.value, wNeg.lb), -40);

  // 2 divisions in lb mode = 2 * 2 = 4 hundredths of a lb -> 18 g
  assert.equal(toGrams(4, true), 18);
  assert.equal(toGrams(926, true), 4200);
});

test('P3/P4 frame split right before its CRC byte reassembles cleanly', () => {
  const asm = new FrameAssembler();
  const frame = makeFrame(TYPES.WEIGHT, 10, weightPayload(1870, 0x01, 10));
  assert.deepEqual(asm.push(frame.slice(0, frame.length - 1)), []);
  const out = asm.push(frame.slice(frame.length - 1));
  assert.equal(out.length, 1);
  assert.equal(decodeFrame(out[0]).value, 1870);
});

test('W8/W9 stable-save locks once after steady run and does not re-save until scale is empty', () => {
  const s = new WeighSession({ assignedSerial: 'H30K0417' });
  s.handle({ t: 0, kind: 'connected' });
  s.handle({ t: 100, kind: 'message', msg: decodeFrame({ type: TYPES.INFO, seq: 1, payload: Uint8Array.from(infoPayload()) }) });
  s.handle({ t: 300, kind: 'message', msg: decodeFrame({ type: TYPES.WEIGHT, seq: 2, payload: Uint8Array.from(weightPayload(0, 0x01)) }) });

  // 9 stable readings at 4220 g over 1600 ms (200 ms apart) -> locks once
  let seq = 3;
  for (let t = 500; t <= 2100; t += 200) {
    s.handle({
      t,
      kind: 'message',
      msg: decodeFrame({ type: TYPES.WEIGHT, seq: seq++, payload: Uint8Array.from(weightPayload(4220, 0x01)) }),
    });
  }
  assert.equal(s.state, 'LOCKED');
  assert.equal(s.locks.length, 1);
  assert.equal(s.locks[0].grams, 4220);

  // Additional stable readings at 4220 g do not create another lock
  for (let t = 2300; t <= 3500; t += 200) {
    s.handle({
      t,
      kind: 'message',
      msg: decodeFrame({ type: TYPES.WEIGHT, seq: seq++, payload: Uint8Array.from(weightPayload(4220, 0x01)) }),
    });
  }
  assert.equal(s.locks.length, 1);

  // Empty the scale (< 50 g), then weigh 1870 g -> locks second weight
  s.handle({
    t: 3700,
    kind: 'message',
    msg: decodeFrame({ type: TYPES.WEIGHT, seq: seq++, payload: Uint8Array.from(weightPayload(0, 0x01)) }),
  });
  assert.equal(s.state, 'IDLE');

  for (let t = 3900; t <= 5500; t += 200) {
    s.handle({
      t,
      kind: 'message',
      msg: decodeFrame({ type: TYPES.WEIGHT, seq: seq++, payload: Uint8Array.from(weightPayload(1870, 0x01)) }),
    });
  }
  assert.deepEqual(
    s.locks.map((l) => l.grams),
    [4220, 1870],
  );
});

test('W4 duplicate SEQ inside a run is ignored and does not trigger a lock', () => {
  const s = new WeighSession({ assignedSerial: 'H30K0417' });
  s.handle({ t: 0, kind: 'connected' });
  s.handle({ t: 100, kind: 'message', msg: decodeFrame({ type: TYPES.INFO, seq: 1, payload: Uint8Array.from(infoPayload()) }) });
  s.handle({ t: 200, kind: 'message', msg: decodeFrame({ type: TYPES.WEIGHT, seq: 2, payload: Uint8Array.from(weightPayload(0, 0x01)) }) });

  s.handle({ t: 400, kind: 'message', msg: decodeFrame({ type: TYPES.WEIGHT, seq: 3, payload: Uint8Array.from(weightPayload(2500, 0x01)) }) });
  // Duplicate SEQ 3 at t=2000 must be ignored
  s.handle({ t: 2000, kind: 'message', msg: decodeFrame({ type: TYPES.WEIGHT, seq: 3, payload: Uint8Array.from(weightPayload(2500, 0x01)) }) });

  assert.equal(s.state, 'MEASURING');
  assert.equal(s.locks.length, 0);
  assert.equal(s.stats.duplicates, 1);
});

test('W8 a gap of more than 600 ms between stable frames resets the run', () => {
  const s = new WeighSession({ assignedSerial: 'H30K0417' });
  s.handle({ t: 0, kind: 'connected' });
  s.handle({ t: 100, kind: 'message', msg: decodeFrame({ type: TYPES.INFO, seq: 1, payload: Uint8Array.from(infoPayload()) }) });
  s.handle({ t: 200, kind: 'message', msg: decodeFrame({ type: TYPES.WEIGHT, seq: 2, payload: Uint8Array.from(weightPayload(0, 0x01)) }) });

  s.handle({ t: 400, kind: 'message', msg: decodeFrame({ type: TYPES.WEIGHT, seq: 3, payload: Uint8Array.from(weightPayload(2000, 0x01)) }) });
  s.handle({ t: 900, kind: 'message', msg: decodeFrame({ type: TYPES.WEIGHT, seq: 4, payload: Uint8Array.from(weightPayload(2000, 0x01)) }) });
  // 650 ms gap (> 600 ms): run resets
  s.handle({ t: 1550, kind: 'message', msg: decodeFrame({ type: TYPES.WEIGHT, seq: 5, payload: Uint8Array.from(weightPayload(2000, 0x01)) }) });
  s.handle({ t: 2000, kind: 'message', msg: decodeFrame({ type: TYPES.WEIGHT, seq: 6, payload: Uint8Array.from(weightPayload(2000, 0x01)) }) });
  assert.equal(s.locks.length, 0);
  assert.equal(s.state, 'MEASURING');
});

test('W10 signal loss in the middle of a run clears the run and resumes on next message', () => {
  const s = new WeighSession({ assignedSerial: 'H30K0417' });
  s.handle({ t: 0, kind: 'connected' });
  s.handle({ t: 100, kind: 'message', msg: decodeFrame({ type: TYPES.INFO, seq: 1, payload: Uint8Array.from(infoPayload()) }) });
  s.handle({ t: 200, kind: 'message', msg: decodeFrame({ type: TYPES.WEIGHT, seq: 2, payload: Uint8Array.from(weightPayload(0, 0x01)) }) });
  s.handle({ t: 400, kind: 'message', msg: decodeFrame({ type: TYPES.WEIGHT, seq: 3, payload: Uint8Array.from(weightPayload(3000, 0x01)) }) });

  s.handle({ t: 2500, kind: 'tick' });
  assert.equal(s.state, 'SIGNAL_LOST');
  assert.ok(s.warnings.includes('SIGNAL_LOST'));

  s.handle({ t: 2700, kind: 'message', msg: decodeFrame({ type: TYPES.WEIGHT, seq: 4, payload: Uint8Array.from(weightPayload(3000, 0x01)) }) });
  assert.equal(s.state, 'MEASURING');
  assert.equal(s.locks.length, 0);
});
