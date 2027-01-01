// ScalePipeline glues the three layers together. This file is complete.
//
//   Bluetooth notification bytes
//      -> FrameAssembler.push()   finds whole frames, checks the CRC   (rules P1 to P6)
//      -> decodeFrame()           turns a frame into a message object  (rules M1 to M8)
//      -> WeighSession.handle()   decides what the agent sees          (rules W1 to W12)
//
// The app (src/scale/useScale.js) and the replay script (scripts/replay-sessions.js)
// both feed events into handle():
//
//   { t: 1234, kind: 'connected' }
//   { t: 1301, kind: 'notify', bytes: Uint8Array }
//   { t: 1500, kind: 'tick' }
//   { t: 9020, kind: 'disconnected' }
//
// t is milliseconds since the app started listening. handle() returns the decoded
// messages from that event, so the app can pass ACK and INFO messages to its AckTracker.

const { FrameAssembler } = require('./FrameAssembler');
const { decodeFrame } = require('./decodeFrame');
const { WeighSession } = require('./WeighSession');

class ScalePipeline {
  constructor({ assignedSerial }) {
    this.assignedSerial = assignedSerial;
    this.assembler = new FrameAssembler();
    this.session = new WeighSession({ assignedSerial });
  }

  handle(ev) {
    const messages = [];
    if (ev.kind === 'notify') {
      for (const frame of this.assembler.push(ev.bytes)) {
        const msg = decodeFrame(frame);
        messages.push(msg);
        this.session.handle({ t: ev.t, kind: 'message', msg });
      }
    } else if (ev.kind === 'connected' || ev.kind === 'disconnected') {
      this.assembler.reset();
      this.session.handle({ t: ev.t, kind: ev.kind });
    } else if (ev.kind === 'tick') {
      this.session.handle({ t: ev.t, kind: 'tick' });
    }
    return messages;
  }

  snapshot() {
    const s = this.session;
    const a = this.assembler.stats || {};
    const ss = s.stats || {};
    return {
      state: s.state,
      liveGrams: s.liveGrams === undefined ? null : s.liveGrams,
      lock: s.lock ? { ...s.lock } : null,
      locks: (s.locks || []).map((l) => ({ ...l })),
      warnings: [...(s.warnings || [])],
      serial: s.serial || null,
      firmware: s.firmware || null,
      assignedSerial: this.assignedSerial,
      stats: {
        framesOk: a.framesOk || 0,
        badChecksum: a.badChecksum || 0,
        bytesDiscarded: a.bytesDiscarded || 0,
        duplicates: ss.duplicates || 0,
        framesLost: ss.framesLost || 0,
        unknownFrames: ss.unknownFrames || 0,
      },
    };
  }
}

module.exports = { ScalePipeline };
