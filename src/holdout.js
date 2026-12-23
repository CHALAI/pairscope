'use strict';

const arena = require('./arena.js');

const competitors = ['flat', 'pooled', 'direct'];
const metrics = ['ranking', ...competitors];
const kept = (winner, policy) => winner === 'left' || winner === 'right' ||
  policy === 'half' || (policy === 'drop_bad' && winner === 'tie');
const rate = (wins, losses, used) => (1 + wins + (used - wins - losses) / 2) / (2 + used);
const zero = () => new Float64Array(metrics.length);

function predictions(model, edge) {
  // One win and one loss as pseudocounts for each empirical fraction.
  const pooled = name => {
    const m = model.get(name);
    return rate(m.wins, m.losses, m.used);
  };
  const a = pooled(edge.a), b = pooled(edge.b);
  return {
    ranking: edge.probability,
    flat: .5,
    pooled: a*(1-b) / (a*(1-b)+b*(1-a)),
    direct: rate(edge.aWins, edge.bWins, edge.used),
  };
}

function summarize(sum, n) {
  return Object.fromEntries(metrics.map((k,i) => [k, sum[i] / n]));
}

// Resample clusters, then divide by the number of *ballots* drawn. This
// targets a per-ballot loss and retains the pairing of all four predictions.
// The fitted training set is fixed throughout this held-out evaluation.
function differences(clusters, mse, seed, draws) {
  const groups = [...clusters.keys()].sort().map(k => clusters.get(k));
  const samples = competitors.map(() => new Float64Array(draws));
  let state = seed;
  if (groups.length > 1) {
    for (let d = 0; d < draws; d++) {
      const sums = zero();
      let size = 0;
      for (let j = 0; j < groups.length; j++) {
        state = state * 48271 % 2147483647;
        const cluster = groups[Math.floor(state / 2147483647 * groups.length)];
        size += cluster.size;
        for (let k = 0; k < metrics.length; k++) sums[k] += cluster.sums[k];
      }
      for (let k = 0; k < samples.length; k++) samples[k][d] = (sums[0] - sums[k+1]) / size;
    }
  }
  return Object.fromEntries(competitors.map((name,i) => {
    const values = samples[i].sort();
    return [name, { delta: mse.ranking - mse[name],
      interval: groups.length > 1 && draws >= 2 ?
        [values[Math.ceil(.025*draws)-1], values[Math.ceil(.975*draws)-1]] : null }];
  }));
}

function evaluate(training, holdout, { ties = 'half', resamples = 2000, seed = 73129 } = {}) {
  if (!Number.isInteger(resamples) || resamples < 0 || resamples > 10000)
    throw new Error('Use 0 to 10,000 resamples.');
  // Use the exact same validation and fit as the ranking workspace.
  const fit = arena.analyze(training, { ties, resamples: 0, seed });
  arena.validate(holdout);
  const trainIds = new Set(training.map(r => r.id));
  const seen = new Set(training.map(r => r.prompt));
  const model = new Map(fit.models.map(m => [m.model, m]));
  const pairs = new Map(fit.pairs.map(p => [p.a + '\0' + p.b, p]));
  const excluded = { repeatedPrompt: 0, tiePolicy: 0, unseenModel: 0, disconnected: 0 };
  const totals = zero(), clusters = new Map(), table = new Map();
  let scored = 0;
  for (const row of holdout) {
    if (trainIds.has(row.id)) throw new Error('The two files repeat a judgment ID. Supply distinct ballots.');
    if (seen.has(row.prompt)) { excluded.repeatedPrompt++; continue; }
    if (!kept(row.winner, ties)) { excluded.tiePolicy++; continue; }
    const { left, right } = row;
    if (!model.has(left) || !model.has(right)) { excluded.unseenModel++; continue; }
    const id = left < right ? left + '\0' + right : right + '\0' + left;
    const e = pairs.get(id);
    if (!e) { excluded.disconnected++; continue; }
    if (!table.has(id)) table.set(id, { a:e.a, b:e.b, train:e.used, test:0, points:0,
      expected:predictions(model,e), sums:zero() });
    const pair = table.get(id);
    const y = row.winner === 'left' || row.winner === 'right' ? Number(row[row.winner] === e.a) : .5;
    if (!clusters.has(row.prompt)) clusters.set(row.prompt, {size:0, sums:zero()});
    const cluster = clusters.get(row.prompt);
    cluster.size++;
    pair.points += y;
    pair.test++;
    scored++;
    for (let k = 0; k < metrics.length; k++) {
      const loss = (pair.expected[metrics[k]] - y)**2;
      pair.sums[k] += loss;
      totals[k] += loss;
      cluster.sums[k] += loss;
    }
  }
  if (!scored) throw new Error('No eligible holdout rows. Check prompt separation, opponents and tie policy.');
  const pairsOut = [...table.keys()].sort().map(key => {
    const { points, sums, ...p } = table.get(key);
    return {...p, actual:points / p.test, mse:summarize(sums,p.test)};
  });
  const mse = summarize(totals,scored);
  const warnings = [...fit.warnings];
  if (clusters.size < 10) warnings.push('Fewer than ten held-out prompt clusters. Estimates can be unstable.');
  if (scored < holdout.length) warnings.push('See exclusions before interpreting results.');
  return {
    format:'pairscope-holdout/v1', settings:{ties,resamples,seed,unit:'prompt',level:.95,
      trainingPenalty:fit.settings.penalty, interval:'conditional on training'},
    training:fit.summary,
    holdout:{rows:holdout.length,scored,prompts:clusters.size,matchups:pairsOut.length,excluded},
    mse, rankingMinus:differences(clusters,mse,seed,resamples), pairs:pairsOut, warnings,
  };
}

// Reserve a fixed number of distinct prompts before inspecting any votes.
// Use one shared file for session conversions, whose IDs are local to a run.
function reserve(rows, fraction, seed = 73129) {
  arena.validate(rows);
  if (!Number.isFinite(fraction) || fraction <= 0 || fraction >= 1)
    throw new Error('Holdout fraction must be between zero and one.');
  if (!Number.isInteger(seed) || seed < 1 || seed >= 2147483647)
    throw new Error('Use a seed between 1 and 2147483646.');
  const prompts = [...new Set(rows.map(r => r.prompt))].sort();
  if (prompts.length < 2) throw new Error('Need at least two distinct prompts to split.');
  const n = Math.min(prompts.length-1, Math.max(1, Math.round(prompts.length*fraction)));
  let state = seed;
  for (let i = 0; i < n; i++) {
    state = state * 16807 % 2147483647;
    const j = i + Math.floor((prompts.length-i) * state / 2147483647);
    [prompts[i], prompts[j]] = [prompts[j], prompts[i]];
  }
  const held = new Set(prompts.slice(0, n));
  const train = [], test = [];
  for (const row of rows) (held.has(row.prompt) ? test : train).push(row);
  return {train, test};
}

module.exports = { evaluate, reserve };
