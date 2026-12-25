'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { analyze } = require('../src/reliability.js');

const mean = values => values.reduce((sum, n) => sum + n, 0) / values.length;
const close = (a, b) => assert.ok(Number.isFinite(a) && Math.abs(a - b) < 1e-12,
  'expected ' + b + ', got ' + a);

// Build each trial in model space before assigning positions. A is longer
// by one Unicode code point, though the two strings have equal UTF-16 length.
function add(rows, prompt, ab, ba, judge = 'J', version = '1') {
  const answer = { A: 'ab', B: '🍒' };
  for (const [left, right, votes] of [['A', 'B', ab], ['B', 'A', ba]]) {
    for (const vote of votes) {
      rows.push({ id: 'v' + rows.length, prompt, judge, judge_version: version, left, right,
        answer_left: answer[left], answer_right: answer[right],
        winner: vote === left ? 'left' : vote === right ? 'right' : vote });
    }
  }
}

// Count actual pairs of ballots, including all off-diagonal combinations.
function changes(x, y) {
  const results = [];
  x.forEach((a, i) => y.forEach((b, j) => {
    if (x !== y || i < j) results.push(Number(a !== b));
  }));
  return mean(results);
}

function reference(ab, ba) {
  if (ab.length < 2 || ba.length < 2)
    return { same: null, swapped: null, extra: null, leftShare: null, longerShare: null };
  const same = mean([changes(ab, ab), changes(ba, ba)]);
  const swapped = changes(ab, ba);
  const share = votes => mean(votes.map(x => x === 'A' ? 1 : x === 'B' ? 0 : .5));
  return { same, swapped, extra: swapped - same, leftShare: mean([share(ab), 1 - share(ba)]),
    longerShare: mean([share(ab), share(ba)]) };
}

test('all four-trial outcomes agree with direct enumeration, including missing votes', () => {
  const rows = [], expected = new Map();
  const options = ['A', 'B', 'tie', 'both_bad', 'refusal', 'skip', null];
  const usable = x => !['refusal', 'skip', null].includes(x);
  for (const a of options) for (const b of options) {
    for (const c of options) for (const d of options) {
      const prompt = 'q' + expected.size;
      add(rows, prompt, [a, b], [c, d]);
      expected.set(prompt, [[a, b].filter(usable), [c, d].filter(usable)]);
    }
  }
  const { cases, summary } = analyze(rows.reverse(), { resamples: 0, budget: 0 });
  assert.equal(cases.length, 7 ** 4);
  assert.equal(summary.matchedCells, 4 ** 4);
  assert.equal(summary.matchedPrompts, 4 ** 4);
  for (const cell of cases) {
    const [ab, ba] = expected.get(cell.prompt);
    expected.delete(cell.prompt);
    assert.equal(cell.ab, ab.length);
    assert.equal(cell.ba, ba.length);
    for (const [key, value] of Object.entries(reference(ab, ba))) {
      if (value === null) assert.equal(cell[key], null);
      else close(cell[key], value);
    }
  }
  assert.equal(expected.size, 0);
});

test('unequal repeats and judge versions retain equal prompt weight', () => {
  const rows = [];
  const groups = [
    [['J', '1', ['A', 'A', 'A'], ['A', 'B']],
      ['J', '2', ['B', 'B'], ['B', 'B', 'B', 'tie']],
      ['K', '1', ['B', 'tie', 'A'], ['A', 'A']],
      ['L', '1', ['tie', 'tie'], ['A', 'both_bad', 'B']]],
    [['J', '1', ['A', 'A'], ['A', 'A']], ['K', '1', ['A', 'A'], ['A', 'A']]],
  ];
  const prompts = groups.map((group, i) => {
    const cells = [], disagreements = [];
    for (const [judge, version, ab, ba] of group) {
      add(rows, 'q' + i, ab, ba, judge, version);
      cells.push(reference(ab, ba));
      for (const [other, , x, y] of group) {
        if (judge < other) disagreements.push(mean([changes(ab, x), changes(ba, y)]));
      }
    }
    const result = { betweenJudges: mean(disagreements) };
    for (const key of Object.keys(cells[0])) result[key] = mean(cells.map(c => c[key]));
    return result;
  });
  const { summary } = analyze(rows, { resamples: 0, budget: 0 });
  assert.equal(summary.matchedCells, 6);
  assert.equal(summary.matchedPrompts, 2);
  for (const key of Object.keys(prompts[0])) close(summary[key], mean(prompts.map(p => p[key])));
});
