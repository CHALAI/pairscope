'use strict';

// Study the released panel calculation, including its handling of blind order.
// The simple alternative changes only the resampling unit, from prompts to votes.
const S = require('../src/session.js');
const P = require('../src/panel.js');

const settings = {
  seed: 910733,
  prompts: 40,
  reviewers: 4,
  trials: 1000,
  resamples: 2000,
  probabilities: { first: 0.45, tie: 0.20, second: 0.35 },
  correlations: [0, 0.25, 0.5, 1],
};

// A separate xorshift32 stream drives trial data. The interval routine uses
// its normal fixed seed, independent of the data generator.
function generator(seed) {
  let x = seed;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 4294967296;
  };
}

function sample(config, random, correlation) {
  const { first, tie } = config.probabilities;
  function draw() {
    const u = random();
    return u < first ? 1 : u < first + tie ? 0 : -1;
  }
  return Array.from({ length: config.prompts }, () => {
    // With probability rho, all reviewers return the same random score.
    // Otherwise scores are independent, with the same marginal distribution.
    const shared = random() < correlation;
    const common = draw();
    return Array.from({ length: config.reviewers }, () => shared ? common : draw());
  });
}

function panel(scores, resamples) {
  const pairs = scores.map((_, i) => ({
    id: String(i + 1), prompt: 'Prompt ' + (i + 1),
    model_a: 'First', model_b: 'Second', answer_a: 'X', answer_b: 'Y',
  }));
  const sessions = scores[0].map((_, j) => {
    const session = S.start(pairs, j + 1);
    scores.forEach((row, i) => {
      const leftWins = S.sides(session, i).left === (row[j] === 1 ? 'a' : 'b');
      session.reviews[i].choice = row[j] === 0 ? 'tie' : leftWins ? 'left' : 'right';
    });
    return session;
  });
  const result = P.analyze(sessions, { resamples });
  const flat = scores.flat();
  const mean = flat.reduce((a, b) => a + b, 0) / flat.length;
  if (Math.abs(result.summary.margin - mean) > 1e-12 || result.summary.votes !== flat.length) {
    throw new Error('The panel and the vote comparator must estimate the same sample margin.');
  }
  return { estimate: mean, prompt: result.summary.interval, vote: P.interval(flat, resamples) };
}

function summarize(numbers) {
  const n = numbers.length;
  const mean = numbers.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(numbers.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1));
  return { mean, sd, mcse: sd / Math.sqrt(n) };
}

function evaluate(intervals, target) {
  // Endpoints count as covered. Allow for 0.45 - 0.35 and 0.10 differing
  // in floating point even when both represent the same population margin.
  const covers = intervals.map(([lo, hi]) => Number(lo <= target + 1e-12 && target <= hi + 1e-12));
  const widths = intervals.map(([lo, hi]) => hi - lo);
  return {
    covered: covers.reduce((s, x) => s + x, 0),
    coverage: summarize(covers),
    width: summarize(widths),
    covers,
  };
}

function run(config) {
  const random = generator(config.seed);
  const { first, second } = config.probabilities;
  const target = first - second;
  const scoreVariance = first + second - target ** 2;
  const results = config.correlations.map(correlation => {
    const draws = Array.from({ length: config.trials }, () =>
      panel(sample(config, random, correlation), config.resamples));
    const { covers: p, ...prompt } = evaluate(draws.map(d => d.prompt), target);
    const { covers: v, ...vote } = evaluate(draws.map(d => d.vote), target);
    const factor = 1 + (config.reviewers - 1) * correlation;
    return {
      correlation,
      expectedMarginSD: Math.sqrt(scoreVariance * factor / (config.prompts * config.reviewers)),
      margin: summarize(draws.map(d => d.estimate)),
      prompt, vote,
      pairedCoverageGain: summarize(p.map((value, i) => value - v[i])),
    };
  });
  return { config, target, results };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length && !(args.length === 1 && args[0] === '--quick')) {
    console.error('Usage: node experiments/coverage.js [--quick]');
    process.exitCode = 2;
  } else {
    const config = args.length ? { ...settings, trials: 3, resamples: 100 } : settings;
    console.log(JSON.stringify(run(config), null, 2));
  }
}

module.exports = { settings, generator, sample, panel, summarize, evaluate, run };
