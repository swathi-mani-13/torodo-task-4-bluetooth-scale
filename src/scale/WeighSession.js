// WeighSession decides what the agent sees: the state of the scale, the live weight,
// and which weights are locked (safe to add to the pickup).
// Rules W1 to W12 in docs/weighing_rules.md.

const { EVENTS, RULES } = require('./constants');
const { toGrams } = require('./units');

class WeighSession {
  constructor({ assignedSerial }) {
    this.assignedSerial = assignedSerial;
    this.state = 'DISCONNECTED';
    this.serial = null;
    this.firmware = null;
    this.windowMs = RULES.WINDOW_MS;
    this.liveGrams = null;
    this.lock = null;
    this.locks = [];
    this.warnings = [];
    this.stats = { duplicates: 0, framesLost: 0, unknownFrames: 0 };

    this.zeroSeen = false;
    this.lastSeq = null;
    this.lastMessageAt = 0;
    this.savedState = null;
    this.run = [];
    this.nextLockId = 1;
  }

  warn(code) {
    if (!this.warnings.includes(code)) {
      this.warnings.push(code);
    }
  }

  checkSignal(t) {
    if (
      this.state !== 'DISCONNECTED' &&
      this.state !== 'WRONG_SCALE' &&
      this.state !== 'FAULT' &&
      this.state !== 'SIGNAL_LOST' &&
      t - this.lastMessageAt > RULES.SIGNAL_TIMEOUT_MS
    ) {
      this.savedState = this.state;
      this.state = 'SIGNAL_LOST';
      this.run = [];
      this.warn('SIGNAL_LOST');
    }
  }

  handle(ev) {
    if (ev.kind === 'connected') {
      // W1: Connect
      this.state = 'WAIT_INFO';
      this.serial = null;
      this.firmware = null;
      this.windowMs = RULES.WINDOW_MS;
      this.zeroSeen = false;
      this.lastSeq = null;
      this.lastMessageAt = ev.t;
      this.savedState = null;
      this.run = [];
      this.lock = null;
      this.liveGrams = null;
      return;
    }

    if (ev.kind === 'disconnected') {
      // W12: Disconnect
      this.state = 'DISCONNECTED';
      this.run = [];
      this.lock = null;
      this.lastSeq = null;
      this.liveGrams = null;
      this.savedState = null;
      return;
    }

    if (ev.kind === 'tick') {
      this.checkSignal(ev.t);
      return;
    }

    if (ev.kind !== 'message') return;

    // Step 1: Signal check (W10)
    this.checkSignal(ev.t);

    // Step 2: If DISCONNECTED, stop
    if (this.state === 'DISCONNECTED') return;

    // Step 3: Remember t and recover from SIGNAL_LOST
    this.lastMessageAt = ev.t;
    if (this.state === 'SIGNAL_LOST') {
      this.state = this.savedState;
      this.savedState = null;
    }

    // Step 4: If WRONG_SCALE or FAULT, stop
    if (this.state === 'WRONG_SCALE' || this.state === 'FAULT') return;

    const msg = ev.msg;

    // Step 5: ACK stops here
    if (msg.kind === 'ack') return;

    // Step 6: SEQ check (W4)
    if (this.lastSeq !== null) {
      if (msg.seq === this.lastSeq) {
        this.stats.duplicates += 1;
        return;
      }
      const missed = (msg.seq - this.lastSeq - 1) & 255;
      if (missed > 0) {
        this.stats.framesLost += missed;
        this.run = [];
      }
    }
    this.lastSeq = msg.seq;

    // Step 7: Unknown or invalid
    if (msg.kind === 'unknown' || msg.kind === 'invalid') {
      this.stats.unknownFrames += 1;
      return;
    }

    // Step 8: INFO (W2, W3)
    if (msg.kind === 'info') {
      this.serial = msg.serial;
      this.firmware = msg.firmware;
      if (msg.serial !== this.assignedSerial) {
        this.state = 'WRONG_SCALE';
        this.warn('WRONG_SCALE');
        this.lock = null;
        this.run = [];
        this.liveGrams = null;
      } else {
        if (msg.fwMajor < 1 || (msg.fwMajor === 1 && msg.fwMinor < 3)) {
          this.windowMs = RULES.OLD_FIRMWARE_WINDOW_MS;
          this.warn('OLD_FIRMWARE');
        } else {
          this.windowMs = RULES.WINDOW_MS;
        }
        if (this.state === 'WAIT_INFO') {
          this.state = 'NEEDS_ZERO';
        }
      }
      return;
    }

    // Step 9: BATTERY (W11)
    if (msg.kind === 'battery') {
      if (msg.percent <= 15) this.warn('LOW_BATTERY');
      if (msg.percent <= 5) this.warn('BATTERY_CRITICAL');
      return;
    }

    // Step 10: EVENT (W11)
    if (msg.kind === 'event') {
      if (msg.code === EVENTS.SENSOR_FAULT) {
        this.state = 'FAULT';
        this.lock = null;
        this.run = [];
        this.liveGrams = null;
        this.warn('SENSOR_FAULT');
      } else if (msg.code === EVENTS.CALIBRATION_DUE) {
        this.warn('CALIBRATION_DUE');
      }
      return;
    }

    // Step 11: WEIGHT
    if (msg.kind !== 'weight') return;

    // 11.1: WAIT_INFO -> stop
    if (this.state === 'WAIT_INFO') return;

    // 11.2: HOLD flag -> warn HOLD_MODE, stop
    if (msg.hold) {
      this.warn('HOLD_MODE');
      return;
    }

    // 11.3: Convert to grams, check UNIT_LB, compute tolerance
    const grams = toGrams(msg.value, msg.lb);
    if (msg.lb) this.warn('UNIT_LB');
    const tolerance = toGrams(2 * msg.division, msg.lb);

    // 11.4: OVERLOAD flag (W6)
    if (msg.overload) {
      if (this.lock) {
        this.lock.status = 'cancelled';
        this.lock = null;
      }
      this.state = 'OVERLOAD';
      this.run = [];
      this.liveGrams = null;
      this.warn('OVERLOAD');
      return;
    }

    // 11.5: liveGrams
    this.liveGrams = grams;

    // 11.6: Recover from OVERLOAD
    if (this.state === 'OVERLOAD') {
      this.state = this.zeroSeen ? 'IDLE' : 'NEEDS_ZERO';
    }

    // 11.7: LOCKED (W9)
    if (this.state === 'LOCKED') {
      if (grams < RULES.REMOVED_BELOW_G) {
        this.lock = null;
        this.state = 'IDLE';
        this.run = [];
      } else if (msg.stable && Math.abs(grams - this.lock.grams) > RULES.CHANGE_LIMIT_G) {
        this.lock.status = 'cancelled';
        this.lock = null;
        this.state = 'MEASURING';
        this.run = [];
      } else {
        return;
      }
    }

    // 11.8: NEEDS_ZERO (W5)
    if (this.state === 'NEEDS_ZERO') {
      if (Math.abs(grams) <= RULES.ZERO_BAND_G) {
        this.zeroSeen = true;
        this.state = 'IDLE';
      } else {
        this.warn('NOT_ZERO');
      }
      return;
    }

    // 11.9: W7 (IDLE or MEASURING)
    if (grams < -RULES.ZERO_BAND_G) {
      this.zeroSeen = false;
      this.state = 'NEEDS_ZERO';
      this.run = [];
      this.warn('NOT_ZERO');
      return;
    }
    if (grams < RULES.MIN_LOAD_G) {
      this.state = 'IDLE';
      this.run = [];
      return;
    }
    this.state = 'MEASURING';

    // 11.10: W8 (Stable run and lock)
    if (!msg.stable) {
      this.run = [];
      return;
    }
    if (this.run.length > 0 && ev.t - this.run[this.run.length - 1].t > RULES.MAX_FRAME_GAP_MS) {
      this.run = [];
    }
    this.run.push({ t: ev.t, grams });

    while (this.run.length > 1) {
      let minG = this.run[0].grams;
      let maxG = this.run[0].grams;
      for (let i = 1; i < this.run.length; i += 1) {
        if (this.run[i].grams < minG) minG = this.run[i].grams;
        if (this.run[i].grams > maxG) maxG = this.run[i].grams;
      }
      if (maxG - minG > tolerance) {
        this.run.shift();
      } else {
        break;
      }
    }

    if (this.run.length >= 1 && this.run[this.run.length - 1].t - this.run[0].t >= this.windowMs) {
      const sorted = this.run.map((r) => r.grams).sort((a, b) => a - b);
      const median = sorted[Math.floor((sorted.length - 1) / 2)];
      const newLock = { id: this.nextLockId, grams: median, t: ev.t, status: 'kept' };
      this.nextLockId += 1;
      this.locks.push(newLock);
      this.lock = newLock;
      this.state = 'LOCKED';
      this.run = [];
    }
  }
}

module.exports = { WeighSession };
