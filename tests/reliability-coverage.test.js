'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const R = require('../src/reliability.js');
const { load } = require('../scripts/reliability.js');

function append(rows, prompt, judge, ab, ba) {
  for (const [left, right, votes] of [['A', 'B', ab], ['B', 'A', ba]]) {
    for (const vote of votes) {
      rows.push({ id: 'r' + rows.length, prompt, judge, judge_version: 'v1', left, right,
        answer_left: left, answer_right: right, winner: vote === left ? 'left' : vote === right ? 'right' : vote });
    }
  }
}

const outcomes = ['A', 'B', 'tie', 'both_bad'];
const opts = { resamples: 0, budget: 0 };
const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-12, x + ' versus ' + y);

// Independent oracle enumerates ordered sequences of added ballots, then
// directly compares every pair of actual judgments without histograms.
function possible(sequence) {
  if (sequence.length >= 2) return [[...sequence]];
  return outcomes.flatMap(v => possible([...sequence, v]));
}

function change(x, y) {
  let different = 0, total = 0;
  for (let i = 0; i < x.length; i++) for (let j = 0; j < y.length; j++) {
    if (x === y && i >= j) continue;
    if (x[i] !== y[j]) different++;
    total++;
  }
  return different / total;
}

test('completion bounds agree with every filling of every short binary or tied sequence', () => {
  const sequences = [[], ...outcomes.map(v => [v]), ...possible([]),
    ['A', 'B', 'tie'], ['A', 'A', 'A', 'B', 'both_bad']];
  const expected = new Map(), rows = [];
  for (const ab of sequences) for (const ba of sequences) {
    const id = 'q' + expected.size;
    append(rows, id, 'J', [...ab, 'refusal'], [...ba, 'skip', null]);
    const values = [];
    for (const x of possible(ab)) for (const y of possible(ba))
      values.push(change(x, y) - (change(x, x) + change(y, y)) / 2);
    expected.set(id, [Math.min(...values), Math.max(...values)]);
  }
  const { cases, coverage } = R.analyze(rows, opts);
  assert.equal(cases.length, sequences.length ** 2);
  assert.equal(coverage.missingWithRefusals, coverage.missingPrompts);
  for (const c of cases) {
    c.completionRange.forEach((value, i) => close(value, expected.get(c.prompt)[i]));
    assert.ok(c.completionRange[0] >= -.5 && c.completionRange[1] <= 1);
  }
  for (const i of [0, 1]) {
    close(coverage.completionRange[i], [...expected.values()].reduce((total, x) => total + x[i], 0) / expected.size);
  }
});

test('question weighting separates excluded, partially covered and fully covered prompts', () => {
  const rows = [];
  append(rows, 'full', 'J', ['A', 'B'], ['A', 'B']); // -.5
  append(rows, 'partial', 'J', ['A', 'A'], ['B', 'B']); // 1
  append(rows, 'partial', 'K', ['A', 'A'], ['A', null]); // 0 for every completion
  append(rows, 'partial', 'L', ['A', 'A'], ['A', 'skip']);
  append(rows, 'missing', 'J', ['A', 'A'], ['B', 'refusal']); // 0 through 1
  const result = R.analyze(rows);
  const { coverage, summary } = result;
  assert.equal(summary.extra, .25);
  assert.equal(coverage.coveredPrompts, 2);
  assert.equal(coverage.fullPrompts, 1);
  assert.equal(coverage.partialPrompts, 1);
  assert.equal(coverage.missingPrompts, 1);
  assert.equal(coverage.includedVotes, 8);
  assert.equal(coverage.excludedUsable, 9);
  assert.equal(coverage.minimumToCover, 1);
  assert.equal(coverage.needed, 3);
  assert.ok(result.cases.every(c => c.prompt === c.promptCoverage));
  assert.deepEqual(coverage.extraRange, [0, .5]);
  // Completing sparse cases changes the partial prompt's contribution from
  // 1 to 1/3. A different target can shift outside the prompt-only range.
  close(coverage.completionRange[0], (-.5 + 1/3) / 3);
  close(coverage.completionRange[1], (-.5 + 1/3 + 1) / 3);
  assert.deepEqual(R.analyze(rows.reverse(), opts).coverage, coverage);
});

test('when no complete cases exist, point estimates stay null and possible ranges remain visible', () => {
  const rows = [];
  append(rows, 'empty', 'J', [null, 'refusal', 'skip'], []);
  const { coverage, summary, plan } = R.analyze(rows, { priority: 'coverage', budget: 4 });
  assert.equal(summary.extra, null);
  assert.equal(summary.extraInterval, null);
  assert.equal(coverage.ab.pending, 1);
  assert.equal(coverage.ab.refusals, 1);
  assert.equal(coverage.ab.skips, 1);
  assert.equal(coverage.ab.usableRate, 0);
  assert.equal(coverage.ba.usableRate, null);
  assert.equal(coverage.unassigned, 2);
  assert.equal(coverage.needed, 4);
  assert.deepEqual(coverage.extraRange, [-.5, 1]);
  assert.deepEqual(coverage.completionRange, [-.5, 1]);
  assert.equal(plan.reused, 1);
  assert.equal(plan.newPrompts, 1);
  const refused = plan.tasks.map(row => ({ ...row, winner: 'refusal' }));
  assert.equal(R.analyze(R.merge(rows, refused, { priority: 'coverage' })).coverage.coveredPrompts, 0);
});

test('coverage priority buys distinct newly covered prompts and round-trips the exact tasks', () => {
  const rows = [];
  append(rows, 'a', 'J', ['A', 'A'], ['A', 'A']);
  append(rows, 'a', 'K', ['A', 'A'], ['B']);
  append(rows, 'b', 'J', ['A', 'A'], ['A']);
  append(rows, 'b', 'K', ['A', 'A'], ['B']);
  append(rows, 'c', 'J', ['A', 'A'], []);
  const first = R.analyze(rows, { budget: 3 });
  const revised = R.replan(rows, first, 3, 'coverage');
  const legacy = R.report(first);
  delete legacy.coverage;
  legacy.settings = { ...legacy.settings };
  delete legacy.settings.priority;
  assert.deepEqual(R.replan(rows, legacy, 3), first);
  assert.equal(first.plan.newPrompts, 1);
  assert.equal(revised.plan.newPrompts, 2);
  assert.equal(revised.plan.minimumToCover, 3);
  assert.equal(revised.coverage.needed, 5);
  assert.deepEqual(revised.plan.tasks.map(t => t.prompt).sort(), ['b', 'c', 'c']);
  assert.deepEqual(revised, R.analyze(rows, { budget: 3, priority: 'coverage' }));
  const returned = revised.plan.tasks.map(t => ({ ...t, winner: 'tie' }));
  assert.throws(() => R.merge(rows, returned, { budget: 3 }), /changed|not pending/);
  const completed = R.merge(rows, returned, { budget: 3, priority: 'coverage' });
  const next = R.analyze(completed, { priority: 'coverage' });
  assert.equal(next.coverage.missingPrompts, 0);
  assert.equal(next.coverage.partialPrompts, 2);
  assert.deepEqual(next.coverage.extraRange, [next.summary.extra, next.summary.extra]);
  assert.equal(next.plan.newPrompts, 0);
  assert.throws(() => R.replan(rows, first, 3, 'unknown'), /priority/);
});

test('selective demo excludes 24 usable votes and regains eight prompts without erasing refusals', () => {
  const partial = R.demo('selective'), complete = R.demo('complete');
  assert.equal(partial.filter((r, i) => r.winner !== complete[i].winner).length, 8);
  assert.ok(partial.every((r, i) => r.winner !== 'refusal' || r.left === 'Birch' && i % 4 === 3));
  const report = load(['--demo', 'selective', '--coverage', '--priority', 'coverage']);
  assert.equal(report.format, 'pairscope-coverage/v1');
  assert.deepEqual(report, R.coverageReport(R.analyze(partial, { priority: 'coverage' })));
  assert.doesNotMatch(JSON.stringify(report), /Aspen|Harbor|ticket-|desk-|answer_|voteIds|"tasks"/);
  assert.deepEqual(report.summary.extraInterval, [0, 0]);
  const c = report.coverage;
  assert.deepEqual([c.usableRate, c.promptRate, c.includedVotes, c.excludedUsable], [.875, .5, 32, 24]);
  assert.deepEqual([c.ab.needed, c.ba.needed, c.ba.refusals, c.missingWithRefusals], [0, 8, 8, 8]);
  assert.deepEqual(c.extraRange, [-.25, .5]);
  assert.deepEqual(c.completionRange, [0, .5]);
  const votes = R.parse(load(['--demo', 'recovery', '--rows']));
  assert.equal(votes.length, 8);
  for (const priority of ['cases', 'coverage']) {
    const restored = R.analyze(R.merge(partial, votes, { priority }));
    assert.equal(restored.summary.rows, 72);
    assert.equal(restored.summary.refusals, 8);
    assert.equal(restored.coverage.missingPrompts, 0);
    assert.equal(restored.summary.extra, .5);
    assert.deepEqual(restored.coverage.completionRange, [.5, .5]);
    assert.deepEqual(restored.summary.extraInterval, R.analyze(complete).summary.extraInterval);
  }
  assert.throws(() => load(['--demo', 'recovery']), /--rows/);
  assert.throws(() => load(['--demo', 'selective', '--coverage', '--cases']), /mode/);
  assert.throws(() => load(['--demo', 'complete', '--priority', 'bad']), /priority/);
});
