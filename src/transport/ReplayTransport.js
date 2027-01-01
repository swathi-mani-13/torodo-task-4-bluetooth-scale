// Plays a recorded session (from src/data/demoSessions.js) as if a scale were connected.
// This file is complete. Same interface as SimulatorTransport (see the top of that file).
//
// A recording cannot answer commands, so canWrite is false and write() does nothing.
// The recording contains its own 'connected' and 'disconnected' events.

const { hexToBytes } = require('../lib/hex');

class ReplayTransport {
  constructor(session, { speed = 1 } = {}) {
    this.kind = 'replay';
    this.canWrite = false;
    this.session = session;
    this.speed = speed;
    this.label = `Replay ${session.id}: ${session.title}`;
    this.listeners = new Set();
    this.timers = [];
    this.connected = false;
    this.playing = false;
  }

  onEvent(cb) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  emit(ev) {
    for (const cb of [...this.listeners]) cb(ev);
  }

  connect() {
    if (this.playing) return Promise.resolve(true);
    this.playing = true;
    const events = this.session.events;
    events.forEach(([t, kind, hex], i) => {
      const timer = setTimeout(() => {
        if (kind === 'c') {
          this.connected = true;
          this.emit({ kind: 'connected' });
        } else if (kind === 'd') {
          this.connected = false;
          this.emit({ kind: 'disconnected' });
        } else if (this.connected) {
          this.emit({ kind: 'notify', bytes: hexToBytes(hex) });
        }
        if (i === events.length - 1) this.playing = false;
      }, t / this.speed);
      this.timers.push(timer);
    });
    return Promise.resolve(true);
  }

  disconnect() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.playing = false;
    if (this.connected) {
      this.connected = false;
      this.emit({ kind: 'disconnected' });
    }
  }

  write() {
    // A recording cannot take commands.
  }
}

module.exports = { ReplayTransport };
