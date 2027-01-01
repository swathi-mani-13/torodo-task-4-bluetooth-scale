// Replays a recorded session file through the pipeline. This file is complete.
// Used by scripts/replay-sessions.js and test/golden-sessions.test.js.
//
// A session file (data/sessions/S01.jsonl) has one event per line:
//   {"t":0,"ev":"connected"}
//   {"t":312,"ev":"notify","hex":"a50e0305..."}
//   {"t":7000,"ev":"disconnected"}
//
// Between two events, replaySession() adds a 'tick' event at every multiple of 250 ms
// (RULES.TICK_MS) that falls strictly between them, the same way the app's timer does.

const { hexToBytes } = require('../lib/hex');
const { ScalePipeline } = require('./pipeline');
const { RULES } = require('./constants');

const RESULT_COLUMNS = [
  'session_id',
  'scale_serial',
  'firmware',
  'frames_ok',
  'bad_checksum',
  'bytes_discarded',
  'duplicates',
  'frames_lost',
  'unknown_frames',
  'locks_kept',
  'locks_cancelled',
  'final_state',
  'warnings',
];

function parseSessionFile(text) {
  return text
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line));
}

function replaySession(events, assignedSerial) {
  const pipeline = new ScalePipeline({ assignedSerial });
  let prevT = null;
  for (const ev of events) {
    if (prevT !== null) {
      for (let k = Math.floor(prevT / RULES.TICK_MS) + 1; k * RULES.TICK_MS < ev.t; k += 1) {
        pipeline.handle({ t: k * RULES.TICK_MS, kind: 'tick' });
      }
    }
    prevT = ev.t;
    if (ev.ev === 'notify') pipeline.handle({ t: ev.t, kind: 'notify', bytes: hexToBytes(ev.hex) });
    else pipeline.handle({ t: ev.t, kind: ev.ev });
  }
  return pipeline;
}

function resultRow(sessionId, pipeline) {
  const snap = pipeline.snapshot();
  const kept = snap.locks.filter((l) => l.status === 'kept').map((l) => String(l.grams));
  const cancelled = snap.locks.filter((l) => l.status === 'cancelled').length;
  return {
    session_id: sessionId,
    scale_serial: snap.serial || '',
    firmware: snap.firmware || '',
    frames_ok: String(snap.stats.framesOk),
    bad_checksum: String(snap.stats.badChecksum),
    bytes_discarded: String(snap.stats.bytesDiscarded),
    duplicates: String(snap.stats.duplicates),
    frames_lost: String(snap.stats.framesLost),
    unknown_frames: String(snap.stats.unknownFrames),
    locks_kept: kept.join(';'),
    locks_cancelled: String(cancelled),
    final_state: snap.state,
    warnings: snap.warnings.join(';'),
  };
}

module.exports = { RESULT_COLUMNS, parseSessionFile, replaySession, resultRow };
