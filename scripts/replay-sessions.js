// Runs every recorded session in data/sessions/ through your pipeline and writes one
// row per session to results/weigh_results.csv. This script is complete.
//
//   node scripts/replay-sessions.js
//   node scripts/replay-sessions.js --out results/weigh_results_old.csv
//   node scripts/replay-sessions.js --only S19,S20 --verbose
//
// --verbose also prints every lock (time, grams, kept or cancelled) for each session.

const fs = require('node:fs');
const path = require('node:path');
const { parseCsv, toCsv } = require('../src/lib/csv');
const { RESULT_COLUMNS, parseSessionFile, replaySession, resultRow } = require('../src/scale/replay');

const root = path.join(__dirname, '..');
const args = process.argv.slice(2);
const argValue = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const outPath = path.resolve(root, argValue('--out') || path.join('results', 'weigh_results.csv'));
const only = argValue('--only') ? argValue('--only').split(',').map((s) => s.trim().toUpperCase()) : null;
const verbose = args.includes('--verbose');

const sessionsDir = path.join(root, 'data', 'sessions');
const index = parseCsv(fs.readFileSync(path.join(sessionsDir, 'index.csv'), 'utf8'));
const rows = [];
let crashes = 0;

for (const entry of index) {
  if (only && !only.includes(entry.session_id)) continue;
  const file = path.join(sessionsDir, `${entry.session_id}.jsonl`);
  let row;
  try {
    const pipeline = replaySession(parseSessionFile(fs.readFileSync(file, 'utf8')), entry.assigned_scale);
    row = resultRow(entry.session_id, pipeline);
    if (verbose) {
      const snap = pipeline.snapshot();
      console.log(`${entry.session_id}: ${entry.field_note}`);
      for (const l of snap.locks) console.log(`   lock #${l.id} at ${l.t} ms: ${l.grams} g (${l.status})`);
      if (snap.locks.length === 0) console.log('   no locks');
    }
  } catch (err) {
    crashes += 1;
    row = { session_id: entry.session_id, final_state: 'CRASH', warnings: String((err && err.message) || err).slice(0, 80) };
  }
  rows.push(row);
}

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, toCsv(rows, RESULT_COLUMNS), 'utf8');

console.table(
  rows.map((r) => ({
    session: r.session_id,
    locks_kept: r.locks_kept,
    cancelled: r.locks_cancelled,
    final: r.final_state,
    bad_crc: r.bad_checksum,
    warnings: r.warnings,
  })),
);
console.log(`Wrote ${rows.length} rows to ${path.relative(root, outPath)}`);
console.log(crashes === 0 ? 'No crashes.' : `${crashes} sessions crashed (final_state = CRASH).`);
