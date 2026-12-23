'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { interval } = require('../src/panel.js');
const { settings, sample, panel, generator, summarize, evaluate, run } = require('./coverage.js');

test('a shared prompt produces identical scores, independent prompts use fresh draws', () => {
  const config = { ...settings, prompts: 1 };
  const sequence = () => {
    const values = [0.5, 0.6, 0.1, 0.6, 0.9, 0.1];
    return () => values.shift();
  };
  assert.deepEqual(sample(config, sequence(), 1), [[0, 0, 0, 0]]);
  assert.deepEqual(sample(config, sequence(), 0), [[1, 0, -1, 1]]);
  assert.deepEqual(sample(config, generator(323), 0.5), sample(config, generator(323), 0.5));
});

test('orientation and ties preserve scores and only the bootstrap unit differs', () => {
  const votes = [[1, 1, 0, -1], [1, 1, 1, 1], [0, 0, 0, 0], [-1, -1, 0, 0]];
  const output = panel(votes, 200);
  assert.equal(output.estimate, 3 / 16);
  assert.deepEqual(output.prompt, interval([0.25, 1, 0, -0.5], 200));
  assert.deepEqual(output.vote, interval(votes.flat(), 200));
});

test('Monte Carlo standard error uses independent trials and counts endpoint hits', () => {
  assert.deepEqual(summarize([1, 3, 5, 7, 9]).mean, 5);
  assert.equal(summarize([1, 2, 3]).sd, 1);
  const result = evaluate([[0.1, 0.1], [0.2, 0.3]], 0.45 - 0.35);
  assert.equal(result.covered, 1);
  assert.equal(result.coverage.mcse, 0.5);
});

test('identical votes on each prompt reduce the effective sample size by four', () => {
  const config = { ...settings, prompts: 8, trials: 3, resamples: 30, correlations: [0, 1] };
  const a = run(config);
  assert.deepEqual(a, run(config));
  assert.equal(a.results[1].expectedMarginSD, 2 * a.results[0].expectedMarginSD);
});

test('published summaries reconcile with their counts and the known trial design', () => {
  const data = require('./coverage.json');
  assert.deepEqual(data.config, settings);
  assert.deepEqual(data.results.map(r => r.correlation), settings.correlations);
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, a + ' differs from ' + b);
  close(data.target, 0.1);
  for (const r of data.results) {
    close(r.expectedMarginSD, Math.sqrt(0.79 * (1 + 3 * r.correlation) / 160));
    close(r.pairedCoverageGain.mean, (r.prompt.covered - r.vote.covered) / settings.trials);
    for (const method of [r.prompt, r.vote]) {
      const probability = method.covered / settings.trials;
      close(method.coverage.mean, probability);
      close(method.coverage.mcse, Math.sqrt(probability * (1 - probability) / (settings.trials - 1)));
      assert.ok(method.width.mean > 0 && method.width.mean <= 2);
    }
  }
});
