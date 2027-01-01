// decodeFrame(frame) turns one frame from FrameAssembler into a message object.
// Rules M1 to M8 in docs/weighing_rules.md. Never throws.

const { TYPES, PAYLOAD_LENGTH, FLAGS } = require('./constants');

function decodeFrame(frame) {
  if (!frame || typeof frame !== 'object') {
    return { kind: 'invalid', type: undefined, seq: undefined };
  }
  const { type, seq } = frame;
  const p = frame.payload || new Uint8Array(0);

  const expectedLen = PAYLOAD_LENGTH[type];
  if (expectedLen === undefined) {
    return { kind: 'unknown', type, seq };
  }
  if (p.length !== expectedLen) {
    return { kind: 'invalid', type, seq };
  }

  switch (type) {
    case TYPES.WEIGHT: {
      const value = (p[0] | (p[1] << 8) | (p[2] << 16) | (p[3] << 24)) >> 0;
      const flags = p[4];
      return {
        kind: 'weight',
        seq,
        value,
        stable: (flags & FLAGS.STABLE) !== 0,
        overload: (flags & FLAGS.OVERLOAD) !== 0,
        tare: (flags & FLAGS.TARE) !== 0,
        lb: (flags & FLAGS.UNIT_LB) !== 0,
        lowBattery: (flags & FLAGS.LOW_BATTERY) !== 0,
        hold: (flags & FLAGS.HOLD) !== 0,
        division: p[5],
      };
    }

    case TYPES.BATTERY:
      return {
        kind: 'battery',
        seq,
        percent: p[0],
        millivolts: p[1] | (p[2] << 8),
      };

    case TYPES.INFO: {
      const serial = String.fromCharCode(p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7]);
      const fwMajor = p[8];
      const fwMinor = p[9];
      return {
        kind: 'info',
        seq,
        serial,
        fwMajor,
        fwMinor,
        firmware: `${fwMajor}.${fwMinor}`,
        capacityKg: p[10] | (p[11] << 8),
        divisionG: p[12],
        model: p[13],
      };
    }

    case TYPES.ACK:
      return {
        kind: 'ack',
        seq,
        command: p[0],
        status: p[1],
      };

    case TYPES.EVENT:
      return {
        kind: 'event',
        seq,
        code: p[0],
      };

    default:
      return { kind: 'unknown', type, seq };
  }
}

module.exports = { decodeFrame };
