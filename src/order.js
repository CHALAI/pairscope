// Keep this engine serializable for offline use in a dedicated worker.
const PairOrder = (function orderEngine(arena) {
  'use strict';
  const { options, fit, rank, solve, interval, sigmoid, SCALE } = arena.estimation;
  const balanced = (difference, side) =>
    (sigmoid(difference + side) + sigmoid(difference - side)) / 2;

  // The side column of the design matrix is all ones. It is redundant
  // exactly when levels exist with level[left] - level[right] = 1 for
  // every observed direction. Check this before adding any penalty.
  function design(count, n) {
    const level = new Array(n), queue = [0];
    level[0] = 0;
    let identifiable = false;
    for (const i of queue) {
      for (let j = 0; j < n; j++) {
        const forward = count[i*n+j], reverse = count[j*n+i];
        if (!forward && !reverse) continue;
        if (level[j] === undefined) {
          level[j] = level[i] + (forward ? -1 : 1);
          queue.push(j);
        }
        if ((forward && level[i] - level[j] !== 1) ||
            (reverse && level[j] - level[i] !== 1)) identifiable = true;
      }
    }
    if (queue.length !== n) return 'disconnected';
    return identifiable ? 'identified' : 'confounded';
  }

  // Residual fraction of the side column's squared norm after projecting
  // out model differences. Adding the all-ones matrix fixes the level mean.
  function overlap(count, n) {
    const h = new Float64Array(n*n).fill(1), x = new Float64Array(n);
    let size = 0;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < i; j++) {
        const total = count[i*n+j] + count[j*n+i], diff = count[i*n+j] - count[j*n+i];
        size += total;
        h[i*n+i] += total;
        h[j*n+j] += total;
        h[i*n+j] -= total;
        x[i] += diff;
        x[j] -= diff;
      }
    }
    solve(h, x, n);
    let residual = 0;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) residual += count[i*n+j] * (1 - x[i] + x[j])**2;
    }
    return Math.min(1, residual / size);
  }

  // Directed sufficient statistics retain orientation. For each observed
  // left/right pair the logistic design row is [e_left - e_right, 1].
  function orderFit(count, points, n) {
    const d = n + 1, x = new Float64Array(d), g = new Float64Array(d), h = new Float64Array(d*d);
    for (let turn = 0; turn < 500; turn++) {
      h.fill(0);
      for (let i = 0; i < d; i++) {
        g[i] = -x[i];
        h[i*d+i] = 1;
      }
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          const total = count[i*n+j];
          if (!total) continue;
          const p = sigmoid(x[i] - x[j] + x[n]);
          const delta = points[i*n+j] - total*p, w = total*p*(1-p);
          g[i] += delta;
          g[j] -= delta;
          g[n] += delta;
          h[i*d+i] += w;
          h[j*d+j] += w;
          h[Math.max(i,j)*d+Math.min(i,j)] -= w;
          h[n*d+i] += w;
          h[n*d+j] -= w;
          h[n*d+n] += w;
        }
      }
      solve(h, g, d);
      let max = 0;
      for (const step of g) max = Math.max(max, Math.abs(step));
      if (max < 1e-10) return x;
      const scale = Math.min(1, 1 / (3*max));
      for (let i = 0; i < d; i++) x[i] += scale*g[i];
    }
    throw new Error('Order fit did not converge.');
  }

  function makeMatched() {
    return { observedCells: 0, cells: 0, prompts: 0, used: 0, leftShare: null,
      leftShareInterval: null, validDraws: 0,
      single: { cells: 0, sameModel: 0, bothLeft: 0, bothRight: 0, bothSplit: 0, oneSplit: 0 } };
  }

  // Average votes within each orientation first. There is no reviewer ID
  // and no basis for aligning individual votes across the two orientations.
  function addCell(matched, totals, prompt, a, b) {
    matched.observedCells++;
    if (!a || !b) return;
    matched.cells++;
    matched.used += a.count + b.count;
    if (!totals.has(prompt)) totals.set(prompt, { cells: 0, sum: 0 });
    const cluster = totals.get(prompt);
    cluster.cells++;
    cluster.sum += .5*(a.points/a.count + b.points/b.count);
    if (a.count !== 1 || b.count !== 1) return;
    const single = matched.single;
    single.cells++;
    if (a.points === .5 && b.points === .5) single.bothSplit++;
    else if (a.points === .5 || b.points === .5) single.oneSplit++;
    else if (a.points !== b.points) single.sameModel++;
    else if (a.points === 1) single.bothLeft++;
    else single.bothRight++;
  }

  function sampler(size, seed) {
    let state = seed;
    return () => {
      state = state * 48271 % 2147483647;
      return Math.floor(state / 2147483647 * size);
    };
  }

  function summarizeMatched(matched, totals, settings, warnings) {
    if (!matched.cells) {
      warnings.push('No retained prompt and model pair was shown in both orders.');
      return;
    }
    const groups = [...totals.keys()].sort().map(key => totals.get(key));
    const n = matched.prompts = groups.length;
    matched.leftShare = groups.reduce((s, group) => s + group.sum, 0) / matched.cells;
    if (n < 10) warnings.push('Fewer than ten prompts contribute to the same-prompt check.');
    if (n < 2 || !settings.resamples) return;
    const values = new Float64Array(settings.resamples), pick = sampler(n, settings.seed);
    for (let d = 0; d < values.length; d++) {
      let sum = 0, cells = 0;
      for (let k = 0; k < n; k++) {
        const group = groups[pick()];
        sum += group.sum;
        cells += group.cells;
      }
      values[d] = sum / cells;
    }
    matched.validDraws = values.length;
    if (values.length >= 2) matched.leftShareInterval = interval(values, values.length);
  }

  // Sort clusters and aggregate each directed pair before resampling.
  function prepare(clusters, group, index, matched, totals) {
    const n = group.models.length;
    const offsets = new Uint32Array(group.prompts + 1), cells = new Uint16Array(group.used);
    const sizes = new Uint32Array(group.used), scores = new Float64Array(group.used);
    const count = new Uint32Array(n*n), points = new Float64Array(n*n);
    let p = 0, at = 0;
    for (const prompt of [...clusters.keys()].sort()) {
      const ordered = new Map();
      for (const row of clusters.get(prompt)) {
        const key = index.get(row.left)*n + index.get(row.right);
        if (!ordered.has(key)) ordered.set(key, { count: 0, points: 0 });
        const cell = ordered.get(key);
        cell.count++;
        cell.points += row.winner === 'left' ? 1 : row.winner === 'right' ? 0 : .5;
      }
      for (const key of [...ordered.keys()].sort((a,b) => a-b)) {
        const pair = ordered.get(key), reverse = (key % n)*n + Math.floor(key/n);
        if (key < reverse || !ordered.has(reverse)) {
          addCell(matched, totals, prompt, pair, ordered.get(reverse));
        }
        cells[at] = key;
        sizes[at] = pair.count;
        scores[at++] = pair.points;
        count[key] += pair.count;
        points[key] += pair.points;
      }
      offsets[++p] = at;
    }
    function resample(pick) {
      count.fill(0);
      points.fill(0);
      for (let j = 0; j < group.prompts; j++) {
        const selected = pick();
        for (let k = offsets[selected]; k < offsets[selected+1]; k++) {
          count[cells[k]] += sizes[k];
          points[cells[k]] += scores[k];
        }
      }
    }
    return { count, points, resample };
  }

  function bootstrap(group, pairs, index, data, settings, warnings) {
    const n = index.size, { resamples, seed } = settings;
    if (group.prompts < 2 || !resamples) return;
    const { count, points, resample } = data, pick = sampler(group.prompts, seed);
    const wins = new Float64Array(n*n), samples = [];
    for (let draw = 0; draw < resamples; draw++) {
      resample(pick);
      const status = design(count, n);
      if (status === 'disconnected') { group.disconnectedDraws++; continue; }
      if (status === 'confounded') { group.confoundedDraws++; continue; }
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          wins[i*n+j] = points[i*n+j] + count[j*n+i] - points[j*n+i];
        }
      }
      samples.push({ standard: fit(wins, n), adjusted: orderFit(count, points, n) });
    }
    const valid = group.validDraws = samples.length, label = 'In component ' + group.id + ', ';
    if (valid < 2 || valid < .9*resamples) {
      warnings.push(label + 'intervals hidden. Need at least two usable draws and 90% usable overall.');
      return;
    }
    if (valid !== resamples) {
      warnings.push(label + 'intervals condition on connectivity and an identifiable position effect.');
    }
    // Retain O(models × draws) parameters. Compute one pair at a time to
    // avoid retaining three full pair × draw matrices on large inputs.
    const limits = fn => interval(Float64Array.from(samples, fn), valid);
    group.leftAtParityInterval = limits(s => sigmoid(s.adjusted[n]));
    group.sideLogOddsInterval = limits(s => s.adjusted[n]);
    for (const pair of pairs) {
      const i = index.get(pair.a), j = index.get(pair.b);
      const base = s => sigmoid(s.standard[i] - s.standard[j]);
      const equal = s => balanced(s.adjusted[i] - s.adjusted[j], s.adjusted[n]);
      pair.standardInterval = limits(base);
      pair.balancedInterval = limits(equal);
      pair.shiftInterval = limits(s => equal(s) - base(s));
    }
  }

  function estimate(group, pairs, models, clusters, matched, totals, settings, warnings) {
    const n = group.models.length, prefix = 'In component ' + group.id + ', ';
    if (n < 2) return;
    const index = new Map(group.models.map((m, i) => [m, i]));
    const data = prepare(clusters, group, index, matched, totals);
    const { count, points } = data;
    let leftPoints = 0;
    for (const pair of pairs) {
      const i = index.get(pair.a), j = index.get(pair.b);
      pair.aLeft = count[i*n+j];
      pair.aRight = count[j*n+i];
      leftPoints += points[i*n+j] + points[j*n+i];
      if (pair.used) group.observedPairs++;
      if (pair.aLeft && pair.aRight) group.reversedPairs++;
    }
    group.leftCredit = leftPoints / group.used;
    group.identifiable = design(count, n) === 'identified';
    if (!group.identifiable) {
      group.overlap = 0;
      warnings.push(prefix + 'model identity and position are confounded. Collect both orders for a pair.');
      return;
    }
    group.overlap = overlap(count, n);
    if (!group.decisive) warnings.push(prefix +
      'all votes split credit. A constant 50% estimate gives no evidence about decisive choices.');
    if (group.prompts < 10) warnings.push(prefix + 'fewer than ten distinct prompts support the fit.');
    if (group.models.some(name => !models.get(name).left || !models.get(name).right))
      warnings.push(prefix + 'some models appear on only one side. Opposite positions require extrapolation.');
    if (!group.reversedPairs) warnings.push(prefix +
      'the position estimate relies on cycles across opponents. No pair was shown in both orders.');
    if (group.overlap < .1) warnings.push(prefix +
      'little variation in position remains after accounting for model identity. Check assignment balance.');
    if (leftPoints === 0 || leftPoints === group.used) warnings.push(prefix +
      'all points went to one side. The fitted effect depends strongly on the penalty.');
    const x = orderFit(count, points, n), ranks = rank(x.slice(0,n));
    group.sideLogOdds = x[n];
    group.leftAtParity = sigmoid(x[n]);
    group.models.forEach((model, i) => {
      models.get(model).balancedScore = x[i]*SCALE;
      models.get(model).balancedRank = ranks[i];
    });
    group.maxShift = 0;
    for (const pair of pairs) {
      const delta = x[index.get(pair.a)] - x[index.get(pair.b)];
      pair.balanced = balanced(delta, x[n]);
      pair.shift = pair.balanced - pair.standard;
      group.maxShift = Math.max(group.maxShift, Math.abs(pair.shift));
    }
    bootstrap(group, pairs, index, data, settings, warnings);
  }

  function analyzeOrder(rows, raw = {}) {
    const settings = options(raw);
    const standard = arena.analyze(rows, { ties: settings.ties, resamples: 0 });
    const { summary } = standard, warnings = [];
    const components = standard.components.map(g => ({ ...g, decisive: 0, confoundedDraws: 0,
      observedPairs: 0, reversedPairs: 0, identifiable: false, overlap: null, leftCredit: null,
      sideLogOdds: null, sideLogOddsInterval: null, leftAtParity: null, leftAtParityInterval: null,
      maxShift: null }));
    const models = standard.models.map(({ model, component, used, rank, score }) =>
      ({ model, component, used, left: 0, right: 0, standardRank: rank, standardScore: score,
        balancedRank: null, balancedScore: null }));
    const pairs = standard.pairs.map(({ a, b, component, used, probability }) =>
      ({ a, b, component, used, aLeft: 0, aRight: 0, standard: probability, balanced: null,
        shift: null, standardInterval: null, balancedInterval: null, shiftInterval: null }));
    const lookup = new Map(models.map(m => [m.model, m]));
    const clusters = components.map(() => new Map());
    for (const row of rows) {
      if ((row.winner === 'both_bad' && settings.ties !== 'half') ||
          (row.winner === 'tie' && settings.ties === 'decisive')) continue;
      const left = lookup.get(row.left), right = lookup.get(row.right);
      left.left++;
      right.right++;
      if (row.winner === 'left' || row.winner === 'right') components[left.component - 1].decisive++;
      const group = clusters[left.component - 1];
      if (!group.has(row.prompt)) group.set(row.prompt, []);
      group.get(row.prompt).push(row);
    }
    if (!summary.used) warnings.push('No comparisons survived the tie policy. All models are unranked.');
    else if (components.length > 1)
      warnings.push('Disconnected comparisons. Interpret scores, ranks and position effects within each component.');
    if (standard.models.some(m => m.used && (m.used === m.wins || m.used === m.losses)))
      warnings.push('A model always won or always lost. Its score depends strongly on the penalty.');
    if (settings.resamples && settings.resamples < 200)
      warnings.push('Fewer than 200 bootstrap draws. Expect unstable interval endpoints.');
    const matched = makeMatched(), totals = new Map();
    for (const g of components) {
      estimate(g, pairs.filter(p => p.component === g.id), lookup, clusters[g.id - 1],
        matched, totals, settings, warnings);
    }
    summarizeMatched(matched, totals, settings, warnings);
    return { format: 'pairscope-order/v1', settings, summary, components, models, pairs, matched, warnings };
  }

  function workerSource() {
    return 'const order = (' + orderEngine.toString() + ')(' + arena.engineSource() + ');\n' +
      'self.onmessage = ({data}) => {\n' +
      '  try { self.postMessage({ result: order.analyzeOrder(data.rows, data.options) }); }\n' +
      '  catch (e) { self.postMessage({ error: e.message }); }\n' +
      '};';
  }
  return { analyzeOrder, workerSource };
})(typeof module !== 'undefined' ? require('./arena.js') : PairArena);

if (typeof module !== 'undefined') module.exports = PairOrder;
