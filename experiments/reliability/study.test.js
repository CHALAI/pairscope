'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { analyze } = require('../../src/reliability.js');
const { batches, judgments, coin } = require('./study.js');
const { settings, scenarios } = require('./results.json');

const first = batches(1).next().value;
const inspect = rows => analyze(rows, { budget: 0, resamples: 0 });

test('reuse changes only copied second judgments of the same prompt and order', () => {
  const fair = judgments(first, 'fair'), reuse = judgments(first, 'reuse');
  const seen = new Map();
  for (const [i, row] of fair.entries()) {
    const key = row.prompt + '/' + row.left;
    const previous = seen.get(key);
    const winner = previous && first[i].copy ? previous : row.winner;
    assert.deepEqual(reuse[i], { ...row, winner });
    seen.set(key, row.winner);
  }
  assert.equal(seen.size, 2 * settings.prompts);
  const { summary } = inspect(reuse);
  assert.equal(summary.matchedPrompts, settings.prompts);
  assert.equal(summary.extra, .2275); // First CLI example in the walkthrough.
  assert.notDeepEqual(fair, reuse);
});

test('refusing one BA trial removes precisely the prompts with an order effect', () => {
  const full = judgments(first, 'mixed'), partial = judgments(first, 'refusals');
  const { cases, summary } = inspect(full);
  const reduced = inspect(partial);
  assert.equal(summary.extra, .5);
  assert.equal(reduced.summary.refusals, summary.rows / 8);
  assert.equal(reduced.summary.extra, 0);
  const prompts = (rows, status) => rows.filter(c => c.status === status).map(c => c.prompt);
  assert.deepEqual(prompts(reduced.cases, 'sparse'), prompts(cases, 'order'));
  partial.forEach((r, i) => {
    if (r.winner === 'refusal') assert.equal(r.left, 'B');
    else assert.deepEqual(r, full[i]);
  });
});

test('stored averages track the known targets over all scheduled batches', () => {
  assert.equal(coin(.5).orderFlag, 2 / 16);
  assert.equal(coin(.5, .25).extra, .125);
  for (const [name, s] of Object.entries(scenarios)) {
    const total = settings.batches * settings.prompts;
    assert.equal(s.trials, total * 4);
    assert.equal(s.matchedPrompts, total - s.refusals);
    const random = ['fair', 'lean', 'reuse'].includes(name);
    for (const [k, target] of Object.entries(s.expectedComplete)) {
      // Broad smoke check, independent of the exact replay in the README.
      assert.ok(Math.abs(s.observed[k] - target) <= (random ? .02 : 0), name + ' ' + k);
    }
  }
});
