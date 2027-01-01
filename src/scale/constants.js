// Numbers from docs/scale_protocol.md and docs/weighing_rules.md. This file is complete.
// Use these names in your code instead of bare numbers.

const SYNC = 0xa5;
const MAX_PAYLOAD = 32;

const TYPES = {
  WEIGHT: 0x01,
  BATTERY: 0x02,
  INFO: 0x03,
  ACK: 0x04,
  EVENT: 0x05,
};

// Payload length (LEN) for each frame type in protocol v1.3.
const PAYLOAD_LENGTH = {
  [TYPES.WEIGHT]: 6,
  [TYPES.BATTERY]: 3,
  [TYPES.INFO]: 14,
  [TYPES.ACK]: 2,
  [TYPES.EVENT]: 1,
};

// Bits in the flags byte of a WEIGHT frame. Bits 6 and 7 are reserved.
const FLAGS = {
  STABLE: 0x01,
  OVERLOAD: 0x02,
  TARE: 0x04,
  UNIT_LB: 0x08,
  LOW_BATTERY: 0x10,
  HOLD: 0x20,
};

// Commands the app writes to the scale.
const COMMANDS = {
  TARE: 0x81,
  SET_UNIT: 0x82, // payload: 0 = kg, 1 = lb
  GET_INFO: 0x83,
};

const EVENTS = {
  SENSOR_FAULT: 0x10,
  CALIBRATION_DUE: 0x11,
};

const ACK_STATUS = { OK: 0, BUSY: 1, REFUSED: 2 };

// Weighing rules (docs/weighing_rules.md, section W).
const RULES = {
  ZERO_BAND_G: 20, // |weight| <= 20 g counts as zero
  MIN_LOAD_G: 100, // lighter loads are never locked
  REMOVED_BELOW_G: 50, // below this the load has been taken off
  CHANGE_LIMIT_G: 50, // a stable change bigger than this cancels a lock
  MAX_FRAME_GAP_MS: 600, // a stable run breaks if two frames are further apart
  SIGNAL_TIMEOUT_MS: 2000, // no frame for longer than this: SIGNAL_LOST
  WINDOW_MS: 1500, // how long a run must last before it locks
  OLD_FIRMWARE_WINDOW_MS: 2500, // the same, for firmware older than 1.3
  TICK_MS: 250, // the app sends a 'tick' event this often
};

const STATES = [
  'DISCONNECTED',
  'WAIT_INFO',
  'NEEDS_ZERO',
  'IDLE',
  'MEASURING',
  'LOCKED',
  'OVERLOAD',
  'SIGNAL_LOST',
  'WRONG_SCALE',
  'FAULT',
];

const WARNINGS = [
  'WRONG_SCALE',
  'OLD_FIRMWARE',
  'NOT_ZERO',
  'UNIT_LB',
  'OVERLOAD',
  'HOLD_MODE',
  'SIGNAL_LOST',
  'LOW_BATTERY',
  'BATTERY_CRITICAL',
  'SENSOR_FAULT',
  'CALIBRATION_DUE',
];

module.exports = {
  SYNC,
  MAX_PAYLOAD,
  TYPES,
  PAYLOAD_LENGTH,
  FLAGS,
  COMMANDS,
  EVENTS,
  ACK_STATUS,
  RULES,
  STATES,
  WARNINGS,
};
