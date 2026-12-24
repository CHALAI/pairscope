// Deliberately self-contained so file:// builds can analyze in an offline worker.
const PairArena = (function arenaEngine() {
  'use strict';
  const MAX_BYTES = 64 * 1024 * 1024;
  const MAX_ROWS = 200000;
  const MAX_MODELS = 50;
  const SCALE = 400 / Math.log(10);
  const columns = new Set(['id', 'prompt', 'left', 'right', 'winner', 'group']);
  const results = new Set(['left', 'right', 'tie', 'both_bad']);
  const policies = new Set(['half', 'drop_bad', 'decisive']);
  const check = (ok, reason) => { if (!ok) throw new Error(reason); };
  const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;

  function validate(rows) {
    check(Array.isArray(rows) && rows.length, 'Supply at least one comparison.');
    check(rows.length <= MAX_ROWS, 'Use at most 200,000 comparisons.');
    const ids = new Set(), models = new Set();
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i], prefix = 'Comparison ' + (i + 1) + ' ';
      check(row && typeof row === 'object' && !Array.isArray(row), prefix + 'must be an object.');
      check(Object.keys(row).every(key => columns.has(key)), prefix + 'has unsupported columns.');
      for (const key of columns) {
        if (key === 'group' && !Object.hasOwn(row, key)) continue;
        const s = row[key], limit = key === 'id' || key === 'prompt' ? 256 : 128;
        check(Object.hasOwn(row, key) && typeof s === 'string' && s.length && s.length <= limit &&
          s.trim() === s && !/[\x00-\x1f\x7f-\x9f\ud800-\udfff]/u.test(s),
          prefix + 'needs a nonempty, trimmed ' + key + ' string (up to ' + limit + ' characters).');
      }
      check(results.has(row.winner), prefix + 'winner must be left, right, tie or both_bad.');
      check(row.left !== row.right, prefix + 'compares a model to itself.');
      check(!ids.has(row.id), prefix + 'repeats a judgment ID.');
      ids.add(row.id);
      models.add(row.left);
      models.add(row.right);
      check(models.size <= MAX_MODELS, 'Use at most 50 models.');
    }
    return [...models].sort();
  }

  function parse(text) {
    check(typeof text === 'string', 'Supply UTF-8 JSON Lines text.');
    check(text.length <= MAX_BYTES && new TextEncoder().encode(text).length <= MAX_BYTES,
      'Use at most 64 MiB of comparisons.');
    const rows = [];
    for (const [i, line] of text.split('\n').entries()) {
      if (!line.trim()) continue;
      let row;
      try { row = JSON.parse(line.replace(/^\uFEFF/, '')); }
      catch { throw new Error('Invalid JSON at line ' + (i + 1) + '.'); }
      // Only flat objects with string fields are accepted. Count keys before
      // duplicate fields can be silently lost to JSON.parse's last-key rule.
      if (row && typeof row === 'object' && !Array.isArray(row)) {
        const parts = line.replace(/"(?:[^"\\]|\\.)*"/g, '');
        check(parts.split(':').length - 1 === Object.keys(row).length,
          'Duplicate or nested fields at line ' + (i + 1) + '.');
      }
      rows.push(row);
      check(rows.length <= MAX_ROWS, 'Use at most 200,000 comparisons.');
    }
    validate(rows);
    return rows;
  }

  function options(raw) {
    check(raw && typeof raw === 'object' && !Array.isArray(raw), 'Supply ranking options as an object.');
    check(Object.keys(raw).every(k => ['resamples', 'seed', 'ties'].includes(k)), 'Unknown ranking option.');
    const { resamples = 500, seed = 73129, ties = 'half' } = raw;
    check(Number.isInteger(resamples) && resamples >= 0 && resamples <= 10000,
      'Use 0 to 10,000 bootstrap samples.');
    check(Number.isInteger(seed) && seed > 0 && seed < 2147483647,
      'Choose an integer seed between 1 and 2147483646.');
    check(policies.has(ties), 'Use half, drop_bad or decisive for ties.');
    return { resamples, seed, ties, penalty: 1, unit: 'prompt', level: .95 };
  }

  function components(names, links) {
    const seen = new Set(), groups = [];
    for (const model of names) {
      if (seen.has(model)) continue;
      const visit = [model];
      seen.add(model);
      for (const key of visit) {
        for (const other of links.get(key)) {
          if (!seen.has(other)) { visit.push(other); seen.add(other); }
        }
      }
      groups.push(visit.sort());
    }
    return groups;
  }

  // Solve H*step = g in place by Cholesky factorization. Only the lower
  // triangle is populated. The fixed unit ridge makes H positive definite.
  function solve(h, step, n) {
    for (let i = 0; i < n; i++) {
      for (let j = 0; j <= i; j++) {
        let x = h[i*n+j];
        for (let k = 0; k < j; k++) x -= h[i*n+k] * h[j*n+k];
        h[i*n+j] = i === j ? Math.sqrt(x) : x / h[j*n+j];
      }
      for (let j = 0; j < i; j++) step[i] -= h[i*n+j] * step[j];
      step[i] /= h[i*n+i];
    }
    for (let i = n - 1; i >= 0; i--) {
      for (let j = i + 1; j < n; j++) step[i] -= h[j*n+i] * step[j];
      step[i] /= h[i*n+i];
    }
  }

  const sigmoid = x => 1 / (1 + Math.exp(-x));

  // Weighted Bradley–Terry log likelihood minus half the squared strength
  // norm. wins[i*n+j] includes a half point for each retained tie.
  function fit(wins, n) {
    const values = new Float64Array(n), g = new Float64Array(n), h = new Float64Array(n*n);
    for (let turn = 0; turn < 500; turn++) {
      h.fill(0);
      for (let i = 0; i < n; i++) {
        g[i] = -values[i];
        h[i*n+i] = 1;
        for (let j = 0; j < i; j++) {
          const count = wins[i*n+j] + wins[j*n+i];
          if (!count) continue;
          const p = sigmoid(values[i] - values[j]);
          const grad = wins[i*n+j] - count*p;
          g[i] += grad;
          g[j] -= grad;
          const weight = count*p*(1-p);
          h[i*n+i] += weight;
          h[j*n+j] += weight;
          h[i*n+j] = -weight;
        }
      }
      solve(h, g, n);
      let max = 0;
      for (const dx of g) max = Math.max(max, Math.abs(dx));
      if (max < 1e-11) return values;
      // Cap changes to pairwise logits at one, then take full Newton steps
      // once close to the optimum. This also handles one-sided matchups.
      const scale = Math.min(1, .5 / max);
      for (let i = 0; i < n; i++) values[i] += scale * g[i];
    }
    throw new Error('Ranking fit did not converge.');
  }

  function rank(values) {
    const rounded = values.map(v => Math.round(v * 1e10));
    return rounded.map(v => 1 + rounded.reduce((r, x) => r + (x > v), 0));
  }

  // Treat either direction as support for an edge. A connected draw may
  // have complete separation, which is handled by the penalty above.
  function connected(wins, n) {
    const queue = [0], seen = new Uint8Array(n);
    seen[0] = 1;
    for (const i of queue) {
      for (let j = 0; j < n; j++) {
        if (!seen[j] && (wins[i*n+j] || wins[j*n+i])) {
          queue.push(j);
          seen[j] = 1;
        }
      }
    }
    return queue.length === n;
  }

  function interval(buffer, size) {
    const sorted = buffer.subarray(0, size).sort();
    return [sorted[Math.ceil(.025 * size) - 1], sorted[Math.ceil(.975 * size) - 1]];
  }

  function estimate(group, edges, stats, clusters, settings, warnings) {
    const { models, id } = group, { seed, resamples } = settings;
    const n = models.length, index = new Map(models.map((m, i) => [m, i]));
    if (n < 2) return;
    const pairs = edges.map(e => [index.get(e.a), index.get(e.b)]);
    const votes = new Float64Array(n*n);
    // Flatten each cluster into a run of directed edge updates. This keeps
    // every judgment of a repeated prompt together in every bootstrap draw.
    const prompts = [...clusters.keys()].sort(), offsets = new Uint32Array(prompts.length + 1);
    const cells = new Uint16Array(group.used), credits = new Float64Array(group.used);
    let start = 0;
    for (let p = 0; p < prompts.length; p++) {
      for (const row of clusters.get(prompts[p])) {
        const i = index.get(row.left), j = index.get(row.right);
        const w = row.winner === 'left' ? 1 : row.winner === 'right' ? 0 : .5;
        votes[i*n+j] += w;
        votes[j*n+i] += 1-w;
        cells[start] = i*n+j;
        credits[start++] = w;
      }
      offsets[p+1] = start;
    }
    const point = fit(votes, n), ranks = rank(point);
    models.forEach((name, i) => {
      Object.assign(stats.get(name), { score: point[i]*SCALE, rank: ranks[i] });
    });
    pairs.forEach(([i, j], k) => { edges[k].probability = sigmoid(point[i]-point[j]); });
    if (prompts.length < 10) warnings.push('Component ' + id + ' has fewer than ten distinct prompt IDs.');
    if (prompts.length < 2 || !resamples) return;
    const buffers = count => Array.from({ length: count }, () => new Float64Array(resamples));
    const scores = buffers(n), positions = buffers(n), probabilities = buffers(edges.length);
    let state = seed;
    for (let draw = 0; draw < resamples; draw++) {
      votes.fill(0);
      for (let p = 0; p < prompts.length; p++) {
        state = state * 48271 % 2147483647;
        const choice = Math.floor(state / 2147483647 * prompts.length);
        for (let k = offsets[choice]; k < offsets[choice+1]; k++) {
          const cell = cells[k];
          votes[cell] += credits[k];
          votes[(cell % n)*n + Math.floor(cell/n)] += 1-credits[k];
        }
      }
      if (!connected(votes, n)) {
        group.disconnectedDraws++;
        continue;
      }
      const sample = fit(votes, n), order = rank(sample), at = group.validDraws++;
      for (let i = 0; i < n; i++) {
        scores[i][at] = sample[i]*SCALE;
        positions[i][at] = order[i];
      }
      for (let i = 0; i < edges.length; i++) {
        const [a,b] = pairs[i];
        probabilities[i][at] = sigmoid(sample[a]-sample[b]);
      }
    }
    const valid = group.validDraws;
    if (group.disconnectedDraws) warnings.push('Component ' + id + ' lost connectivity in ' +
      group.disconnectedDraws + ' of ' + resamples + ' draws. Intervals condition on connectivity.');
    if (valid < 2 || valid < .9*resamples) {
      warnings.push('Component ' + id + ' intervals are hidden. Need two usable draws and at least 90% connectivity.');
      return;
    }
    models.forEach((name, i) => {
      Object.assign(stats.get(name), { interval: interval(scores[i], valid), rankInterval: interval(positions[i], valid) });
    });
    edges.forEach((edge, i) => { edge.interval = interval(probabilities[i], valid); });
  }

  function analyze(rows, raw = {}) {
    const settings = options(raw), names = validate(rows), warnings = [];
    const stats = new Map(), neighbors = new Map(), ids = new Map(), direct = new Map();
    for (const model of names) {
      stats.set(model, { model, component: null, rank: null, score: null, interval: null, rankInterval: null,
        played: 0, used: 0, prompts: 0, wins: 0, losses: 0, ties: 0, bothBad: 0, opponents: 0,
        left: 0, right: 0 });
      neighbors.set(model, new Set());
      ids.set(model, new Set());
    }
    function edge(a, b) {
      const key = a + '\0' + b;
      if (!direct.has(key)) direct.set(key, { a, b, component: null, played: 0, used: 0, aWins: 0,
        bWins: 0, ties: 0, bothBad: 0, probability: null, interval: null });
      return direct.get(key);
    }
    const summary = { rows: rows.length, prompts: 0, models: names.length, components: 0, used: 0,
      leftWins: 0, rightWins: 0, ties: 0, bothBad: 0, leftShare: null };
    const observed = new Set(), used = [];
    for (const row of rows) {
      const { left, right, winner, prompt } = row;
      const a = stats.get(left), b = stats.get(right);
      const link = left < right ? edge(left, right) : edge(right, left);
      a.played++;
      b.played++;
      a.left++;
      b.right++;
      link.played++;
      if (winner === 'left' || winner === 'right') {
        const win = row[winner];
        summary[winner + 'Wins']++;
        stats.get(win).wins++;
        (win === left ? b : a).losses++;
        link[win === link.a ? 'aWins' : 'bWins']++;
      } else {
        const field = winner === 'tie' ? 'ties' : 'bothBad';
        a[field]++;
        b[field]++;
        link[field]++;
        summary[field]++;
        if (settings.ties === 'decisive' || (winner === 'both_bad' && settings.ties === 'drop_bad')) continue;
      }
      observed.add(prompt);
      used.push(row);
      a.used++;
      b.used++;
      link.used++;
      ids.get(left).add(prompt);
      ids.get(right).add(prompt);
      neighbors.get(left).add(right);
      neighbors.get(right).add(left);
    }
    const decided = summary.leftWins + summary.rightWins;
    summary.leftShare = decided ? summary.leftWins / decided : null;
    summary.prompts = observed.size;
    summary.used = used.length;
    const groups = components(names, neighbors).map((models, i) => ({
      id: i + 1, models, used: 0, prompts: 0, validDraws: 0, disconnectedDraws: 0,
    }));
    summary.components = groups.length;
    const clusters = groups.map(() => new Map());
    for (const g of groups) {
      for (const key of g.models) {
        Object.assign(stats.get(key), { component: g.id, prompts: ids.get(key).size,
          opponents: neighbors.get(key).size });
      }
    }
    for (const row of used) {
      const i = stats.get(row.left).component - 1;
      groups[i].used++;
      if (!clusters[i].has(row.prompt)) clusters[i].set(row.prompt, []);
      clusters[i].get(row.prompt).push(row);
    }
    if (groups.length > 1) warnings.push('Disconnected comparisons. Scores and ranks only apply within each component.');
    if (!used.length) warnings.push('No comparisons survived the tie policy. All models are unranked.');
    if (used.length && !decided) warnings.push('All retained comparisons split credit. No decisive preferences were observed.');
    if (names.some(m => !stats.get(m).used)) warnings.push('Models with no retained comparisons have no score or rank.');
    if (names.some(m => {
      const x = stats.get(m);
      return x.used > 0 && (x.used === x.wins || x.used === x.losses);
    })) warnings.push('A model always won or always lost. Its score depends strongly on the penalty.');
    if (names.some(m => !stats.get(m).left || !stats.get(m).right))
      warnings.push('Some models appear on only one side. Position and model effects may be confounded.');
    if (summary.leftShare !== null && Math.abs(summary.leftShare - .5) > .1)
      warnings.push('More than 60% of decisive choices favor one side. Check assignments and model mix.');
    if (settings.resamples > 0 && settings.resamples < 200)
      warnings.push('Fewer than 200 bootstrap draws. Expect unstable interval endpoints.');
    const pairs = [], models = [];
    for (const group of groups) {
      const local = [];
      const { models: keys } = group;
      group.prompts = clusters[group.id - 1].size;
      for (let i = 0; i < keys.length; i++) {
        for (let j = i + 1; j < keys.length; j++) {
          const e = edge(keys[i], keys[j]);
          e.component = group.id;
          local.push(e);
        }
      }
      estimate(group, local, stats, clusters[group.id - 1], settings, warnings);
      pairs.push(...local);
      models.push(...keys.map(key => stats.get(key)).sort((a,b) => a.rank - b.rank || compare(a.model, b.model)));
    }
    const excludedPairs = [...direct.values()].filter(e => !e.component)
      .sort((x,y) => compare(x.a, y.a) || compare(x.b, y.b));
    return { format: 'pairscope-rank/v1', settings, summary, models, pairs, components: groups, excludedPairs, warnings };
  }

  function engineSource() {
    return '(' + arenaEngine.toString() + ')()';
  }

  function workerSource() {
    return 'const engine = ' + engineSource() + ';\n' +
      'self.onmessage = ({data}) => {\n' +
      '  try { self.postMessage(Object.hasOwn(data,"text") ? {rows: engine.parse(data.text)} :\n' +
      '    {result: engine.analyze(data.rows, data.options)}); }\n' +
      '  catch (e) { self.postMessage({error: e.message}); }\n' +
      '};';
  }

  // The order diagnostic uses the same solver, score scale and interval rule.
  const estimation = { options, fit, rank, solve, interval, sigmoid, SCALE };
  return { MAX_BYTES, MAX_ROWS, MAX_MODELS, parse, validate, analyze, workerSource, engineSource, estimation };
})();

if (typeof module !== 'undefined') module.exports = PairArena;
