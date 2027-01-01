// A pretend Tolmaap H30 scale that runs inside the app. This file is complete.
//
// It behaves like docs/scale_protocol.md: five WEIGHT frames a second, a BATTERY frame
// every 10 seconds, answers to TARE / SET_UNIT / GET_INFO, and Bluetooth notifications
// split into pieces of 1 to 20 bytes. The Simulator panel on the Weigh screen calls the
// control methods at the bottom (hang, removeAll, setLb, loseSignal, dropLink, ...).
//
// Transport interface (the Replay transport has the same one):
//   transport.kind       'simulator' or 'replay'
//   transport.label      text to show on screen
//   transport.canWrite   true if commands can be written
//   transport.onEvent(cb)  cb({ kind: 'connected' | 'disconnected' | 'notify', bytes });
//                          returns a function that stops the callbacks
//   transport.connect()    Promise<boolean>: true when connected (and 'connected' was sent),
//                          false if the scale could not be reached
//   transport.disconnect() closes the link; sends 'disconnected' if it was connected
//   transport.write(bytes) writes one command frame to the scale
//
// The simulator has its own CRC code, so a bug in your crc8.js cannot hide itself.

const CAPACITY_G = 30000;
const DIVISION_G = 10;
const LB_DIVISION = 2;

function simCrc8(bytes, start, end) {
  let crc = 0;
  for (let i = start; i < end; i += 1) {
    crc ^= bytes[i];
    for (let k = 0; k < 8; k += 1) crc = crc & 0x80 ? ((crc << 1) ^ 0x07) & 0xff : (crc << 1) & 0xff;
  }
  return crc;
}

function simFrame(type, seq, payload) {
  const out = new Uint8Array(payload.length + 5);
  out[0] = 0xa5;
  out[1] = payload.length;
  out[2] = type;
  out[3] = seq & 0xff;
  out.set(payload, 4);
  out[out.length - 1] = simCrc8(out, 1, out.length - 1);
  return out;
}

function int32le(value) {
  const v = value | 0;
  return [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff];
}

// Small seeded random generator, so the simulator behaves the same every time.
function makeRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class SimulatorTransport {
  constructor({ serial = 'H30K0417', firmware = [1, 3], label, seed = 417 } = {}) {
    this.kind = 'simulator';
    this.canWrite = true;
    this.serial = serial;
    this.firmware = firmware;
    this.label = label || `Simulator: scale ${serial}, firmware ${firmware[0]}.${firmware[1]}`;
    this.random = makeRandom(seed);
    this.listeners = new Set();
    this.connected = false;
    this.timer = null;
    this.seq = 0;
    // the physical scale
    this.load = 0;
    this.loadFrom = 0;
    this.loadChangedAt = 0;
    this.offset = 0;
    this.tare = 0;
    this.lb = false;
    this.hold = false;
    this.holdValue = null;
    this.battery = 82;
    this.history = [];
    this.lastBatteryAt = 0;
    this.faultPending = false;
    this.calibrationPending = false;
    // the radio
    this.outageUntil = 0;
    this.silentUntil = 0;
    this.commandsToLose = 0;
  }

  onEvent(cb) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  emit(ev) {
    for (const cb of [...this.listeners]) cb(ev);
  }

  connect() {
    if (this.connected) return Promise.resolve(true);
    return new Promise((resolve) => {
      setTimeout(() => {
        if (this.connected) {
          resolve(true);
          return;
        }
        if (Date.now() < this.outageUntil) {
          resolve(false);
          return;
        }
        this.connected = true;
        this.seq = Math.floor(this.random() * 256);
        this.history = [];
        this.lastBatteryAt = 0;
        this.emit({ kind: 'connected' });
        this.timer = setInterval(() => this.everyFifthOfASecond(), 200);
        resolve(true);
      }, 300);
    });
  }

  disconnect() {
    if (!this.connected) return;
    this.connected = false;
    clearInterval(this.timer);
    this.timer = null;
    this.emit({ kind: 'disconnected' });
  }

  write(bytes) {
    if (!this.connected || bytes.length < 5 || bytes[0] !== 0xa5) return;
    const len = bytes[1];
    if (bytes.length !== len + 5 || simCrc8(bytes, 1, len + 4) !== bytes[len + 4]) return; // bad command: ignored
    if (this.commandsToLose > 0) {
      this.commandsToLose -= 1; // lost on the radio: no answer
      return;
    }
    const type = bytes[2];
    const seq = bytes[3];
    setTimeout(() => {
      if (!this.connected) return;
      if (type === 0x81) {
        this.tare = Math.round((this.gross(Date.now()) + this.offset) / DIVISION_G) * DIVISION_G;
        this.send(simFrame(0x04, seq, [0x81, 0]));
      } else if (type === 0x82 && len === 1) {
        this.lb = bytes[4] === 1;
        this.send(simFrame(0x04, seq, [0x82, 0]));
      } else if (type === 0x83) {
        const [maj, min] = this.firmware;
        const info = [...Array.from(this.serial, (c) => c.charCodeAt(0)), maj, min, 30, 0, DIVISION_G, 0x30];
        this.sendCounted(0x03, info);
      }
    }, 60 + Math.floor(this.random() * 40));
  }

  // ---------------------------------------------------------------- inside the scale
  gross(now) {
    const dt = (now - this.loadChangedAt) / 1000;
    const step = this.load - this.loadFrom;
    if (dt < 0.15) return this.loadFrom + (step * dt) / 0.15;
    if (step <= 0) return this.load;
    return this.load + step * 0.28 * Math.exp(-(dt - 0.15) / 0.45) * Math.cos((2 * Math.PI * (dt - 0.15)) / 0.62);
  }

  everyFifthOfASecond() {
    const now = Date.now();
    if (this.calibrationPending) {
      this.calibrationPending = false;
      this.sendCounted(0x05, [0x11]);
    }
    if (this.faultPending) {
      this.faultPending = false;
      this.sendCounted(0x05, [0x10]);
    }
    if (now - this.lastBatteryAt >= 10000) {
      this.lastBatteryAt = now;
      const mv = 3400 + this.battery * 8;
      this.sendCounted(0x02, [this.battery, mv & 0xff, mv >> 8]);
    }
    const net = this.gross(now) + this.offset - this.tare;
    let flags = 0;
    let value;
    let division = this.lb ? LB_DIVISION : DIVISION_G;
    if (this.tare !== 0) flags |= 0x04;
    if (this.battery <= 15) flags |= 0x10;
    if (net > CAPACITY_G + 9 * DIVISION_G) {
      value = 0x7fffffff;
      division = DIVISION_G;
      flags |= 0x02;
      this.history = [];
    } else {
      let noise = 0;
      if (Math.abs(net) >= 50) {
        const r = this.random();
        noise = r < 0.07 ? 1 : r < 0.14 ? -1 : 0;
      }
      const q = this.lb
        ? Math.round(net / 4.5359237 / LB_DIVISION) * LB_DIVISION + noise * LB_DIVISION
        : Math.round(net / DIVISION_G) * DIVISION_G + noise * DIVISION_G;
      if (this.lb) flags |= 0x08;
      this.history.push(q);
      if (this.history.length > 4) this.history.shift();
      const h = this.history;
      const early = this.firmware[0] === 1 && this.firmware[1] < 3;
      const stable = early
        ? h.length >= 2 && Math.abs(h[h.length - 1] - h[h.length - 2]) <= 4 * division
        : h.length >= 4 && Math.max(...h) - Math.min(...h) <= 2 * division;
      if (this.hold) {
        if (this.holdValue === null) this.holdValue = q;
        value = this.holdValue;
        flags |= 0x20 | 0x01;
      } else {
        this.holdValue = null;
        value = q;
        if (stable) flags |= 0x01;
      }
    }
    this.sendCounted(0x01, [...int32le(value), flags, division]);
  }

  sendCounted(type, payload) {
    const frame = simFrame(type, this.seq, payload);
    this.seq = (this.seq + 1) & 0xff;
    this.send(frame);
  }

  // The serial bridge: split the frame into 1 to 3 pieces.
  send(frame) {
    if (!this.connected || Date.now() < this.silentUntil) return;
    let start = 0;
    while (start < frame.length) {
      const left = frame.length - start;
      const size = left <= 3 || this.random() < 0.6 ? left : 1 + Math.floor(this.random() * (left - 1));
      this.emit({ kind: 'notify', bytes: frame.slice(start, start + size) });
      start += size;
    }
  }

  // ---------------------------------------------------------------- controls for the Simulator panel
  setLoad(grams) {
    this.loadFrom = this.gross(Date.now());
    this.load = grams;
    this.loadChangedAt = Date.now();
  }

  hang(grams) {
    this.setLoad(this.load + grams);
  }

  removeAll() {
    this.setLoad(0);
  }

  setOffset(grams) {
    this.offset = grams;
  }

  setLb(on) {
    this.lb = on;
  }

  setHold(on) {
    this.hold = on;
  }

  setBattery(percent) {
    this.battery = percent;
    this.lastBatteryAt = 0;
  }

  loseSignal(ms) {
    this.silentUntil = Date.now() + ms;
  }

  loseNextCommands(n) {
    this.commandsToLose = n;
  }

  dropLink(outageMs) {
    this.outageUntil = Date.now() + outageMs;
    this.disconnect();
  }

  sensorFault() {
    this.faultPending = true;
  }

  calibrationDue() {
    this.calibrationPending = true;
  }
}

module.exports = { SimulatorTransport };
