'use strict';

// Refit the shipped estimator for each condition. Only aggregate counts, model
// labels and fitted summaries leave this script, never IDs or example text.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { analyze, parse } = require('../../src/arena.js');

const settings = { models: 8, seed: 23719, resamples: 2000 };
const sum = xs => xs.reduce((v, x) => v + x, 0);

function fit(rows, config, ties = 'half', resamples = config.resamples) {
  const output = analyze(rows, { ties, resamples, seed: config.seed });
  const { summary, models, components } = output;
  if (models.length !== config.models || components.length !== 1 ||
      models.some(m => !Number.isFinite(m.score) || m.rank === null)) {
    throw new Error('A split lost the common model set or its comparison graph disconnected.');
  }
  assert.equal(summary.rows, rows.length);
  assert.equal(sum(models.map(m => m.used)), 2 * summary.used);
  assert.equal(sum(output.pairs.map(p => p.used)), summary.used);
  return output;
}

// Keep a uniform orientation even when A and B swap screen sides.
function split(rows, a, b) {
  const held = rows.filter(r => (r.left === a && r.right === b) || (r.left === b && r.right === a));
  if (!held.length) throw new Error('A direct matchup is missing.');
  const prompts = new Set(held.map(r => r.prompt));
  const train = rows.filter(r => !prompts.has(r.prompt));
  return { train, held, purged: rows.length - train.length - held.length };
}

function points(r, model) {
  if (r.winner === 'tie' || r.winner === 'both_bad') return 0.5;
  return Number(r[r.winner] === model);
}

function rawOdds(rows, model) {
  let games = 0, total = 0;
  for (const r of rows) {
    if (r.left !== model && r.right !== model) continue;
    games++;
    total += points(r, model);
  }
  // Half a point of smoothing on each side even for winless models.
  return (total + 0.5) / (games - total + 0.5);
}

function matchup(rows, a, b, config) {
  const { train, held, purged } = split(rows,a,b);
  const refit = fit(train, config, 'half', 0);
  const pair = refit.pairs.find(p => (p.a === a && p.b === b) || (p.a === b && p.b === a));
  assert.equal(pair.played, 0);
  const x = rawOdds(train,a), y = rawOdds(train,b);
  const predictions = { flat: 0.5, pooled: x / (x+y), fitted: pair.a === a ? pair.probability : 1 - pair.probability };
  const target = held.map(r => points(r,a));
  const observed = sum(target) / target.length;
  const mse = {};
  for (const [name,estimate] of Object.entries(predictions)) {
    assert.ok(Number.isFinite(estimate) && estimate >= 0 && estimate <= 1);
    // Average over individual held votes, including ties at 0.5.
    mse[name] = sum(target.map(value => (value - estimate) ** 2)) / target.length;
  }
  return { a, b, held: held.length, purged, train: train.length, observed, predictions, mse };
}

function validate(rows, primary, config) {
  const direct = primary.pairs.filter(p => p.played > 0);
  const folds = direct.map(({a,b}) => matchup(rows,a,b,config));
  assert.equal(sum(folds.map(f => f.held)), rows.length);
  const metrics = {};
  for (const method of ['flat', 'pooled', 'fitted']) {
    metrics[method] = {
      voteMSE: sum(folds.map(f => f.mse[method] * f.held)) / rows.length,
      pairMSE: sum(folds.map(f => (f.predictions[method] - f.observed) ** 2)) / folds.length,
      pairMAE: sum(folds.map(f => Math.abs(f.predictions[method] - f.observed))) / folds.length,
    };
  }
  return { metrics, folds };
}

function run(rows, config = settings) {
  if (rows.some(r => !['Single','Multi'].includes(r.group) || r.winner === 'both_bad'))
    throw new Error('Expected Single or Multi with only left, right or tie outcomes.');
  const analyses = {
    overall: fit(rows, config),
    decisive: fit(rows, config, 'decisive'),
    single: fit(rows.filter(r => r.group === 'Single'), config),
    multi: fit(rows.filter(r => r.group === 'Multi'), config),
  };
  const validation = validate(rows, analyses.overall, config);
  return { settings: config, analyses, validation };
}

if (require.main === module) {
  try {
    if (process.argv.length !== 3) throw new Error('Usage: node experiments/arena/study.js prepared.jsonl');
    const text = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(process.argv[2]));
    const data = run(parse(text));
    process.stdout.write(JSON.stringify(data,null,2) + '\n');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
module.exports = { run, settings, split, points, rawOdds, matchup };
