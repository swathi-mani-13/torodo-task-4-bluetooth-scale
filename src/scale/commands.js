// Commands from the app to the scale (docs/scale_protocol.md section 7, rules C1 to C5).

const { SYNC, ACK_STATUS } = require('./constants');
const { crc8 } = require('./crc8');

function encodeCommand(command, seq, payload = []) {
  const p = payload instanceof Uint8Array ? payload : Uint8Array.from(payload);
  const out = new Uint8Array(p.length + 5);
  out[0] = SYNC;
  out[1] = p.length;
  out[2] = command & 0xff;
  out[3] = seq & 0xff;
  out.set(p, 4);
  out[out.length - 1] = crc8(out, 1, out.length - 1);
  return out;
}

class AckTracker {
  constructor({ timeoutMs = 800, maxAttempts = 3 } = {}) {
    this.timeoutMs = timeoutMs;
    this.maxAttempts = maxAttempts;
    this.pending = [];
  }

  sent(command, seq, t) {
    this.pending.push({
      command,
      seq: seq & 0xff,
      attempt: 1,
      lastSentAt: t,
    });
  }

  tick(t) {
    const actions = [];
    const remaining = [];
    for (const item of this.pending) {
      if (t - item.lastSentAt >= this.timeoutMs) {
        if (item.attempt >= this.maxAttempts) {
          actions.push({ action: 'fail', command: item.command, seq: item.seq });
        } else {
          item.attempt += 1;
          item.lastSentAt = t;
          actions.push({ action: 'resend', command: item.command, seq: item.seq, attempt: item.attempt });
          remaining.push(item);
        }
      } else {
        remaining.push(item);
      }
    }
    this.pending = remaining;
    return actions;
  }

  ack(msg) {
    if (!msg) return null;
    const idx = this.pending.findIndex((p) => p.seq === msg.seq && p.command === msg.command);
    if (idx < 0) return null;
    this.pending.splice(idx, 1);
    return {
      command: msg.command,
      seq: msg.seq,
      ok: msg.status === ACK_STATUS.OK,
      status: msg.status,
    };
  }

  resolve(command) {
    const idx = this.pending.findIndex((p) => p.command === command);
    if (idx < 0) return null;
    const [item] = this.pending.splice(idx, 1);
    return {
      command: item.command,
      seq: item.seq,
      ok: true,
      status: ACK_STATUS.OK,
    };
  }
}

module.exports = { encodeCommand, AckTracker };
