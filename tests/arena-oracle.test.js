const { test } = require('node:test');
const assert = require('node:assert/strict');
const arena = require('../src/arena.js');

function close(actual, expected, tolerance) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
    'expected ' + expected + ', got ' + actual);
}

// With only two models the optimal log strengths are x and -x. Solve the
// first score equation directly by bisection, independent of the matrix fit.
function solveTwo(credit, total) {
  let lo = -total, hi = total;
  for (let step = 0; step < 80; step++) {
    const x = (lo + hi) / 2;
    if (credit - total / (1 + Math.exp(-2 * x)) > x) lo = x;
    else hi = x;
  }
  return (lo + hi) / 2;
}

function add(rows, a, b, outcome, flip, prompt) {
  const left = flip ? b : a, right = flip ? a : b;
  const winner = outcome === left ? 'left' : outcome === right ? 'right' : outcome;
  rows.push({ id: 'vote' + rows.length, prompt, left, right, winner });
}

test('two-model fits agree with bisection under complete separation and fractional outcomes', () => {
  for (const [wins, losses, ties, bad] of [[5000, 0, 0, 0], [0, 11, 0, 0], [4, 19, 7, 13]]) {
    const rows = [];
    for (const [choice, count] of [['Z', wins], ['A', losses], ['tie', ties], ['both_bad', bad]]) {
      for (let i = 0; i < count; i++) add(rows, 'Z', 'A', choice, i % 3 === 0, 'p' + i);
    }
    for (const [policy, draws] of [['half', ties + bad], ['drop_bad', ties], ['decisive', 0]]) {
      const x = solveTwo(wins + draws / 2, wins + losses + draws);
      const result = arena.analyze(rows, { ties: policy, resamples: 0 });
      const score = x * 400 / Math.LN10;
      close(result.models.find(m => m.model === 'Z').score, score, 1e-6);
      close(result.models.find(m => m.model === 'A').score, -score, 1e-6);
      close(result.pairs[0].probability, 1 / (1 + Math.exp(2 * x)), 1e-9);
    }
  }
});

// Construct preferences in model space before assigning screen positions.
// A directed cycle keeps every graph connected even with all draws removed.
function graph(size) {
  const edges = [];
  let state = 54797 + size;
  function pick(n) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor(n * state / 2 ** 32);
  }
  for (let a = 0; a < size; a++) {
    edges.push([a, (a + 1) % size, a]);
    for (let i = 0; i < 3; i++) {
      const b = (a + 1 + pick(size - 1)) % size;
      const repeat = 1 + pick(9);
      for (let j = 0; j < repeat; j++) edges.push([a, b, [a, b, 'tie', 'both_bad'][pick(4)]]);
    }
  }
  return edges;
}

test('fits satisfy the unaggregated ridge equations across cycles, permutations and tie rules', () => {
  for (const size of [3, 4, 7, 11, 16, 29]) {
    const edges = graph(size);
    for (const ties of ['half', 'drop_bad', 'decisive']) {
      const reference = [];
      for (const reversed of [false, true]) {
        const label = i => 'm' + (reversed ? size - i : i);
        const rows = [];
        edges.forEach(([a, b, win], i) => add(rows, label(a), label(b),
          typeof win === 'number' ? label(win) : win, (i % 3 === 1) !== reversed, 'p' + (i % 11)));
        if (reversed) rows.reverse();
        const result = arena.analyze(rows, { ties, resamples: 0 });
        assert.equal(result.models.length, size);
        assert.equal(result.pairs.length, size * (size - 1) / 2);
        const strength = new Map(result.models.map(m => [m.model, m.score * Math.LN10 / 400]));
        const theta = Array.from({ length: size }, (_, i) => strength.get(label(i)));
        if (reversed) theta.forEach((x, i) => close(x, reference[i], 1e-8));
        else reference.push(...theta);

        // The log likelihood has Hessian bounded above by -I due to the
        // penalty. A zero gradient characterizes the unique global optimum.
        const residual = theta.map(x => -x);
        for (const [a, b, win] of edges) {
          if (win === 'both_bad' && ties !== 'half') continue;
          if (win === 'tie' && ties === 'decisive') continue;
          const credit = win === a ? 1 : win === b ? 0 : 0.5;
          const delta = credit - 1 / (1 + Math.exp(theta[b] - theta[a]));
          residual[a] += delta;
          residual[b] -= delta;
        }
        residual.forEach(g => close(g, 0, 1e-7));
        for (const pair of result.pairs) {
          const odds = Math.exp(strength.get(pair.a) - strength.get(pair.b));
          close(pair.probability, odds / (1 + odds), 1e-9);
        }
      }
    }
  }
});

test('bootstrap interval retains whole prompts and refits the penalty at each draw size', () => {
  const rows = [];
  for (let i = 0; i < 17; i++) add(rows, 'A', 'B', 'A', i % 2, 'first');
  for (let i = 0; i < 3; i++) add(rows, 'A', 'B', 'B', i % 2, 'second');

  // Two independent draws of a prompt give only three possible data sets.
  // Both extremes carry probability 1/4. Nearest-rank 95% endpoints should
  // therefore be the all-B fit on 6 votes and the all-A fit on 34 votes.
  const report = arena.analyze(rows, { seed: 73129, resamples: 500 });
  const model = report.models.find(m => m.model === 'A');
  const limits = [solveTwo(0, 6), solveTwo(34, 34)];
  for (const [i, x] of limits.entries()) {
    close(model.interval[i], x * 400 / Math.LN10, 1e-6);
    close(report.pairs[0].interval[i], 1 / (1 + Math.exp(-2 * x)), 1e-9);
  }
  assert.deepEqual(model.rankInterval, [1, 2]);
});
