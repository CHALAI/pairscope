const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { spawnSync } = require('node:child_process');
const S = require('../src/session.js');
const P = require('../src/panel.js');
const demo = require('../src/panel-demo.js');

test('the panel example counts co-judgments, ties, exclusions and equal prompt weights', () => {
  const { summary: s, rows } = P.analyze(demo());
  assert.equal(s.shared, 7);
  assert.equal(s.agreements, 11);
  assert.equal(s.comparisons, 17);
  assert.equal(s.split, 3);
  assert.deepEqual([s.afterReveal, s.open, s.absent, s.skipped], [1, 1, 1, 1]);
  assert.deepEqual([s.a, s.b, s.tie, s.votes], [9, 6, 5, 20]);
  assert.ok(Math.abs(s.margin - 13 / 48) < 1e-12);
  assert.ok(Math.abs(s.margin - (s.a - s.b) / s.votes) > .1);
  assert.equal(rows[0].cells[0].left, 'a');
  assert.equal(rows[0].cells[1].left, 'b');
  assert.equal(rows[4].agreements, 3);
  assert.equal(rows[5].cells[2].category, 'afterReveal');
  assert.equal(rows[5].cells[2].outcome, 'b');
  assert.equal(rows[7].outcome, 'sparse');
});

test('reject duplicate and edited copies of the same session, mismatched data or bare prompts', () => {
  const [first, second] = demo();
  const changed = structuredClone(first);
  changed.reviews[0].choice = 'tie';
  assert.throws(() => P.analyze([first, first]), /repeats the seed/);
  assert.throws(() => P.analyze([first, changed]), /repeats the seed/);
  assert.throws(() => P.analyze([first, second.pairs]), /downloaded session/);
  assert.throws(() => P.analyze([first, null]), /downloaded session/);
  const other = structuredClone(second);
  other.pairs.forEach(pair => pair.model_a = 'Edited');
  assert.throws(() => P.analyze([first, other]), /different pair of models/);
  for (const key of ['prompt', 'answer_a', 'answer_b']) {
    const copy = structuredClone(second);
    copy.pairs[0][key] += ' ';
    assert.throws(() => P.analyze([first, copy]), /different prompt or answer/);
  }
});

test('matching prompt text under a different ID is surfaced and remains distinct', () => {
  const [first, second] = demo();
  second.pairs[0].id = 'other-lobby';
  const result = P.analyze([first, second]);
  assert.equal(result.repeated, 2);
  assert.equal(result.rows.length, 9);
  assert.deepEqual(result.rows.filter(r => r.repeated).map(r => r.id), ['lobby', 'other-lobby']);
  assert.equal(result.rows[0].comparisons, 0);
  assert.equal(result.rows[0].cells[1], null);
});

test('interval is reproducible, invariant to prompt ordering and undefined with only one prompt', () => {
  assert.equal(P.interval([1]), null);
  assert.equal(P.interval([1, 1], 0), null);
  assert.deepEqual(P.interval([1, 1]), [1, 1]);
  assert.deepEqual(P.interval([1, -1]), [-1, 1]);
  const original = demo();
  const reordered = structuredClone(original);
  reordered[0].pairs.reverse();
  reordered[0].reviews.reverse();
  assert.deepEqual(P.analyze(original).summary.interval, P.analyze(reordered).summary.interval);
  assert.throws(() => P.analyze(original, { resamples: 1e9 }), /bootstrap/);
});

test('no explicit blind judgments produce no agreement or margin', () => {
  const inputs = demo().map(s => S.start(s.pairs, s.seed));
  inputs[0].revealed = true;
  S.vote(inputs[0], 'tie');
  S.vote(inputs[1], 'skip');
  const { summary } = P.analyze(inputs);
  assert.equal(summary.votes, 0);
  assert.equal(summary.agreement, null);
  assert.equal(summary.margin, null);
  assert.equal(summary.interval, null);
});

test('report includes row IDs and anonymized positions and omits free text and seeds', () => {
  const sessions = demo();
  const output = P.report(P.analyze(sessions.map(session => JSON.stringify(session))));
  const serialized = JSON.stringify(output);
  assert.equal(output.rows[0].id, 'lobby');
  assert.deepEqual(output.rows[0].decisions, ['a', 'b', 'tie']);
  assert.deepEqual(output.rows[5].decisions, ['a', 'a', 'afterReveal']);
  assert.equal(output.rows[7].decisions[2], 'absent');
  assert.equal(output.reviewers[0].seed, undefined);
  assert(!serialized.includes('six-word'));
  assert(!serialized.includes('alternative'));
  assert(!serialized.includes('calls outside'));
});

test('limits cover the union of IDs across partial assignments', () => {
  const [first, second] = demo();
  const rows = Array.from({ length: 1001 }, (_, n) => ({ ...first.pairs[0], id: 'i' + n }));
  const extra = rows.map(row => ({ ...row, id: 'j' + row.id }));
  assert.throws(() => P.analyze([S.start(rows, 1), S.start(extra, 2)]), /exceeds 2,000/);
  assert.throws(() => P.analyze([second]), /2–20/);
  assert.throws(() => P.analyze(Array(21).fill(first)), /2–20/);
});

test('CLI emits the same report and never leaves partial stdout on rejected input', t => {
  const dir = mkdtempSync(join(tmpdir(), 'pairscope-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const files = demo().map((s, i) => {
    const path = join(dir, 'review ' + i + '.json');
    writeFileSync(path, JSON.stringify(s));
    return path;
  });
  const run = (...args) => spawnSync(process.execPath, [join(__dirname, '../scripts/panel.js'), ...args], { encoding: 'utf8' });
  const good = run(...files);
  assert.equal(good.status, 0, good.stderr);
  assert.deepEqual(JSON.parse(good.stdout), P.report(P.analyze(demo())));
  const bad = run(files[0], files[0]);
  assert.equal(bad.status, 1);
  assert.equal(bad.stdout, '');
  assert.match(bad.stderr, /repeats the seed/);
});

test('the checked-in example sessions reproduce the in-app panel exactly', () => {
  const { load } = require('../scripts/panel.js');
  const files = [1, 2, 3].map(i => join(__dirname, '../examples/panel/reviewer-' + i + '.json'));
  assert.deepEqual(load(files), P.report(P.analyze(demo())));
});
