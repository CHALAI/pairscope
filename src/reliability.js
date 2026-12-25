// Judgments are grouped by exact content and provenance. The same engine runs
// in the CLI and a self-contained worker in the portable HTML file.
const PairReliability = (function reliabilityEngine() {
  'use strict';
  const MAX_BYTES = 32 * 1024 * 1024, MAX_ROWS = 50000;
  const check = (ok, reason) => { if (!ok) throw new Error(reason); };
  const compare = (x, y) => x < y ? -1 : x > y ? 1 : 0;
  const sum = xs => xs.reduce((x, y) => x + y, 0);
  const mean = xs => xs.length ? sum(xs) / xs.length : null;
  const jsonl = rows => rows.map(row => JSON.stringify(row) + '\n').join('');
  const columns = new Set(['id', 'prompt', 'prompt_text', 'prompt_version', 'judge', 'judge_version',
    'rubric_version', 'left', 'right', 'answer_left', 'answer_right', 'answer_left_version',
    'answer_right_version', 'winner']);
  const pairColumns = new Set(['id', 'prompt', 'prompt_version', 'model_a', 'model_b',
    'answer_a', 'answer_b', 'answer_a_version', 'answer_b_version']);
  const outcomes = ['left', 'right', 'tie', 'both_bad', 'refusal', 'skip', null];

  function validateSize(text, reserve = 0) {
    check(typeof text === 'string' && text.length <= MAX_BYTES &&
      new TextEncoder().encode(text).length + reserve <= MAX_BYTES, 'Use at most 32 MiB of UTF-8 data.');
  }

  function label(value, key, prefix = 'Each task ') {
    check(typeof value === 'string' && value && value.trim() === value && value.length <= 256 &&
      !/[\x00-\x1f\x7f-\x9f\ud800-\udfff]/u.test(value),
      prefix + 'needs a nonempty, trimmed ' + key + ' string of up to 256 characters.');
  }

  function validate(rows, pairs = false) {
    const limit = pairs ? MAX_ROWS / 4 : MAX_ROWS;
    check(Array.isArray(rows) && rows.length && rows.length <= limit,
      pairs ? 'Supply 1 to 12,500 raw pairs.' : 'Supply 1 to 50,000 judgments.');
    const ids = new Set(), allowed = pairs ? pairColumns : columns;
    const [left, right] = pairs ? ['model_a', 'model_b'] : ['left', 'right'];
    const answers = pairs ? ['answer_a', 'answer_b'] : ['answer_left', 'answer_right'];
    for (const [i, row] of rows.entries()) {
      const prefix = 'Row ' + (i + 1) + ' ';
      check(row && typeof row === 'object' && !Array.isArray(row), prefix + 'must be an object.');
      check(Object.keys(row).every(k => allowed.has(k)), prefix + 'contains unsupported fields.');
      const id = pairs && !Object.hasOwn(row, 'id') ? String(i + 1) : row.id;
      label(id, 'id', prefix);
      check(!ids.has(id), prefix + 'repeats an ID.');
      ids.add(id);
      label(row[left], left, prefix);
      label(row[right], right, prefix);
      check(row[left] !== row[right], prefix + 'must compare two distinct models.');
      if (!pairs) {
        for (const key of ['judge', 'judge_version', 'prompt']) label(row[key], key, prefix);
        check(outcomes.includes(row.winner),
          prefix + 'winner must be left, right, tie, both_bad, refusal, skip or null.');
      }
      for (const key of [...answers, pairs ? 'prompt' : 'prompt_text']) {
        if (key === 'prompt_text' && !Object.hasOwn(row, key)) continue;
        const value = row[key];
        check(typeof value === 'string' && value.trim() && value.length <= 100000 &&
          !/[\ud800-\udfff]/u.test(value), prefix + 'needs nonempty ' + key + ' text up to 100,000 characters.');
      }
      for (const key of ['prompt_version', 'rubric_version']) {
        if (Object.hasOwn(row, key)) label(row[key], key, prefix);
      }
      const versions = answers.map(key => key + '_version');
      if (versions.some(key => Object.hasOwn(row, key))) {
        for (const key of versions) label(row[key], key, prefix);
      }
    }
    return rows;
  }

  function read(text, pairs) {
    validateSize(text);
    const source = text.trim(), rows = [];
    function decode(line, where) {
      let result;
      try { result = JSON.parse(line); }
      catch { throw new Error('Invalid JSON ' + where + '.'); }
      const values = Array.isArray(result) ? result : [result];
      // Flat string/null fields only. Count separators before duplicate keys
      // can silently change the intended identity of a reviewer or response.
      const colons = line.replace(/"(?:[^"\\]|\\.)*"/g, '').match(/:/g);
      check(values.every(v => v && typeof v === 'object' && !Array.isArray(v)), 'Expected flat objects ' + where + '.');
      check((colons?.length || 0) === values.reduce((n, v) => n + Object.keys(v).length, 0),
        'Duplicate or nested fields ' + where + '.');
      return result;
    }
    if (source.startsWith('[')) return validate(decode(source, 'array'), pairs);
    for (const [i, line] of source.split('\n').entries()) {
      if (!line.trim()) continue;
      rows.push(decode(line, 'on line ' + (i + 1)));
      check(rows.length <= MAX_ROWS, 'Use at most 50,000 rows.');
    }
    return validate(rows, pairs);
  }

  const parse = text => read(text, false);
  const parsePairs = text => read(text, true);

  function options(raw, pairs = false) {
    const allowed = pairs ? ['judge', 'judge_version', 'rubric_version', 'seed'] : ['budget', 'resamples', 'seed', 'priority'];
    check(raw && typeof raw === 'object' && !Array.isArray(raw) &&
      Object.keys(raw).every(key => allowed.includes(key)), 'Unknown reliability option.');
    const { seed = 73129, budget = 8, resamples = 500 } = raw;
    check(Number.isInteger(seed) && seed > 0 && seed < 2147483647, 'Use a seed from 1 to 2147483646.');
    for (const [key, value] of Object.entries({ budget, resamples })) {
      check(Number.isInteger(value) && value >= 0 && value <= 10000,
        'Use an integer from 0 to 10,000 for ' + key + '.');
    }
    if (pairs) {
      label(raw.judge, 'judge');
      label(raw.judge_version, 'judge_version');
      if (Object.hasOwn(raw, 'rubric_version')) label(raw.rubric_version, 'rubric_version');
      return { ...raw, seed };
    }
    const { priority = 'cases' } = raw;
    check(['cases', 'coverage'].includes(priority), 'Choose cases or coverage for priority.');
    return { seed, budget, resamples, priority, unit: 'prompt', level: .95 };
  }

  function random(seed) {
    return size => {
      seed = seed * 48271 % 2147483647;
      return Math.floor(seed / 2147483647 * size);
    };
  }

  function shuffle(items, pick) {
    for (let i = items.length - 1; i > 0; i--) {
      const j = pick(i + 1);
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  }

  function reverse(row) {
    const result = { ...row, left: row.right, right: row.left,
      answer_left: row.answer_right, answer_right: row.answer_left };
    if (row.answer_left_version) {
      result.answer_left_version = row.answer_right_version;
      result.answer_right_version = row.answer_left_version;
    }
    return result;
  }

  // A reproducible ID namespace helps combine separate reviewers' schedules.
  // Matching always uses the full values. Duplicate IDs are rejected.
  function namespace(judge, version, seed) {
    let h = 2166136261;
    const key = JSON.stringify([judge, version]);
    for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
    return (h >>> 0).toString(36) + '-' + seed + '-';
  }

  function template(pairs, raw = {}) {
    validate(pairs, true);
    const { seed, ...judge } = options(raw, true), pick = random(seed);
    const prefix = 'trial-' + namespace(judge.judge, judge.judge_version, seed);
    const base = pairs.map((p, i) => {
      const task = { prompt: p.id ?? String(i + 1), prompt_text: p.prompt, ...judge,
        left: p.model_a, right: p.model_b, answer_left: p.answer_a, answer_right: p.answer_b, winner: null };
      if (p.prompt_version) task.prompt_version = p.prompt_version;
      if (p.answer_a_version) {
        task.answer_left_version = p.answer_a_version;
        task.answer_right_version = p.answer_b_version;
      }
      return task;
    });
    // Each pass interleaves questions, with a complementary pass for every
    // assignment. Shuffle the four passes as well as the tasks within each.
    const passes = [];
    for (let round = 0; round < 2; round++) {
      const offset = pick(2);
      const flip = shuffle(base.map((_, i) => (i + offset) % 2), pick);
      const pass = base.map((row, i) => flip[i] ? reverse(row) : row);
      passes.push(shuffle(pass, pick), shuffle(pass.map(reverse), pick));
    }
    const tasks = shuffle(passes, pick).flat().map((task, i) => ({ id: prefix + (i + 1), ...task }));
    // Reserve six bytes for each null becoming the longest verdict, "both_bad".
    validateSize(jsonl(tasks), tasks.length * 6);
    return tasks;
  }

  // Keep every version of the same prompt together during resampling.
  // Within that cluster, isolate identical tasks, then individual judges.
  function group(rows) {
    const prompts = new Map();
    for (const row of rows.slice().sort((x, y) => compare(x.id, y.id))) {
      if (!prompts.has(row.prompt)) prompts.set(row.prompt, new Map());
      const items = prompts.get(row.prompt), ab = row.left < row.right ? row : reverse(row);
      const item = JSON.stringify([row.prompt_text, row.prompt_version, row.rubric_version, ab.left,
        ab.right, ab.answer_left, ab.answer_right, ab.answer_left_version, ab.answer_right_version]);
      if (!items.has(item)) items.set(item, new Map());
      const cells = items.get(item), key = JSON.stringify([row.judge, row.judge_version]);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(row);
    }
    return [...prompts.keys()].sort().map(prompt => prompts.get(prompt));
  }

  const outcomesUsed = ['a', 'b', 'tie', 'both_bad'];
  const empty = () => ({ a: 0, b: 0, tie: 0, both_bad: 0 });
  const length = text => Array.from(text).length;
  const change = (counts, n) => sum(outcomesUsed.map(k => counts[k] * (n - counts[k]))) / (n * (n - 1));
  const swapped = (x, y, ab, ba) => sum(outcomesUsed.map(k => x[k] * (ba - y[k]))) / (ab * ba);

  // Complete only deficient orientations, without replacing any usable vote.
  // Two blanks have ten unordered fillings across the four verdict types.
  function fillings(counts, need) {
    if (!need) return [counts];
    const result = [];
    for (const [i, first] of outcomesUsed.entries()) {
      const once = { ...counts, [first]: counts[first] + 1 };
      if (need === 1) result.push(once);
      else for (const second of outcomesUsed.slice(i)) result.push({ ...once, [second]: once[second] + 1 });
    }
    return result;
  }

  function completionRange(c) {
    if (!c.ab && !c.ba) return [-.5, 1];
    const ab = c.ab + c.needAB, ba = c.ba + c.needBA;
    const xs = fillings(c.countsAB, c.needAB), ys = fillings(c.countsBA, c.needBA);
    let lower = Infinity, upper = -Infinity;
    for (const x of xs) for (const y of ys) {
      const extra = swapped(x, y, ab, ba) - (change(x, ab) + change(y, ba)) / 2;
      lower = Math.min(lower, extra);
      upper = Math.max(upper, extra);
    }
    return [lower, upper];
  }

  function evaluate(rows, id) {
    const row = rows[0].left < rows[0].right ? rows[0] : reverse(rows[0]);
    const cell = { id, prompt: row.prompt, judge: row.judge, judge_version: row.judge_version,
      a: row.left, b: row.right, lengthA: length(row.answer_left), lengthB: length(row.answer_right),
      voteIds: rows.map(r => r.id), ab: 0, ba: 0, rowsAB: 0, rowsBA: 0, countsAB: empty(), countsBA: empty(),
      ties: 0, bothBad: 0, refusals: 0, skips: 0, pending: 0,
      same: null, swapped: null, extra: null, leftShare: null, longerShare: null, betweenJudges: null };
    if (row.prompt_version) cell.prompt_version = row.prompt_version;
    if (row.rubric_version) cell.rubric_version = row.rubric_version;
    if (row.answer_left_version) {
      cell.answer_a_version = row.answer_left_version;
      cell.answer_b_version = row.answer_right_version;
    }
    for (const r of rows) {
      const ab = r.left === cell.a;
      if (ab) cell.rowsAB++;
      else cell.rowsBA++;
      if (r.winner === null) { cell.pending++; continue; }
      if (r.winner === 'refusal') { cell.refusals++; continue; }
      if (r.winner === 'skip') { cell.skips++; continue; }
      const counts = ab ? cell.countsAB : cell.countsBA;
      if (ab) cell.ab++;
      else cell.ba++;
      if (r.winner === 'left' || r.winner === 'right') counts[r[r.winner] === cell.a ? 'a' : 'b']++;
      else {
        counts[r.winner]++;
        cell.ties++;
        if (r.winner === 'both_bad') cell.bothBad++;
      }
    }
    const { ab, ba, countsAB: x, countsBA: y } = cell;
    cell.needAB = Math.max(0, 2 - ab);
    cell.needBA = Math.max(0, 2 - ba);
    if (cell.needAB || cell.needBA) {
      cell.status = 'sparse';
      cell.completionRange = completionRange(cell);
      const gaps = [[cell.needAB, 'AB'], [cell.needBA, 'BA']].filter(([n]) => n);
      cell.reason = 'Collect ' + gaps.map(([n, order]) => n + ' more ' + order + (n === 1 ? ' vote' : ' votes')).join(' and ') + '.';
      return cell;
    }
    // Count ordered pairs without self-pairing, giving the two orientations
    // equal weight even when one received many more votes.
    cell.same = (change(x, ab) + change(y, ba)) / 2;
    cell.swapped = swapped(x, y, ab, ba);
    cell.extra = cell.swapped - cell.same;
    cell.completionRange = [cell.extra, cell.extra];
    cell.leftShare = .5 + .25 * ((x.a - x.b) / ab - (y.a - y.b) / ba);
    if (cell.lengthA !== cell.lengthB) {
      const sign = cell.lengthA > cell.lengthB ? 1 : -1;
      cell.longerShare = .5 + sign * .25 * ((x.a - x.b) / ab + (y.a - y.b) / ba);
    }
    if (cell.same) {
      cell.status = 'unstable';
      cell.reason = 'Judgments changed even in the same order.';
    } else if (cell.swapped) {
      cell.status = 'order';
      cell.reason = 'Each order was consistent, but the two orders gave different outcomes.';
    } else {
      cell.status = 'stable';
      cell.reason = 'Every usable judgment gave the same outcome.';
    }
    return cell;
  }

  function coverageAudit(rows, cases, prompts) {
    const side = () => ({ rows: 0, usable: 0, refusals: 0, skips: 0, pending: 0, needed: 0, unassigned: 0 });
    const ab = side(), ba = side(), byPrompt = new Map();
    for (const row of rows) {
      const order = row.left < row.right ? ab : ba;
      order.rows++;
      if (row.winner === 'refusal') order.refusals++;
      else if (row.winner === 'skip') order.skips++;
      else if (row.winner === null) order.pending++;
      else order.usable++;
    }
    let includedVotes = 0;
    for (const c of cases) {
      if (!byPrompt.has(c.prompt)) byPrompt.set(c.prompt, []);
      byPrompt.get(c.prompt).push(c);
      if (c.status !== 'sparse') includedVotes += c.ab + c.ba;
      ab.needed += c.needAB;
      ba.needed += c.needBA;
      ab.unassigned += Math.max(0, 2 - c.rowsAB);
      ba.unassigned += Math.max(0, 2 - c.rowsBA);
    }
    for (const order of [ab, ba]) {
      order.usableRate = order.rows ? order.usable / order.rows : null;
    }
    let partialPrompts = 0, missingWithRefusals = 0, minimumToCover = 0;
    const completion = [0, 0];
    for (const cells of byPrompt.values()) {
      const n = cells.filter(c => c.status !== 'sparse').length;
      const state = !n ? 'missing' : n < cells.length ? 'partial' : 'full';
      if (state === 'partial') partialPrompts++;
      if (state === 'missing') {
        minimumToCover += cells.reduce((min, c) => Math.min(min, c.needAB + c.needBA), 4);
        if (cells.some(c => c.refusals)) missingWithRefusals++;
      }
      for (const c of cells) c.promptCoverage = state;
      for (const i of [0, 1]) completion[i] += mean(cells.map(c => c.completionRange[i]));
    }
    // Keep already represented prompts fixed for extraRange, including
    // partially covered ones. The completion scenario instead includes every
    // recorded case in each prompt. These are two distinct estimands.
    const total = byPrompt.size, missing = total - prompts.length, usable = ab.usable + ba.usable;
    const observed = sum(prompts.map(p => p.extra));
    return { coveredPrompts: prompts.length, missingPrompts: missing, partialPrompts,
      fullPrompts: prompts.length - partialPrompts, missingWithRefusals, promptRate: prompts.length / total,
      usableRate: usable / rows.length, includedVotes, excludedUsable: usable - includedVotes,
      ab, ba, needed: ab.needed + ba.needed, unassigned: ab.unassigned + ba.unassigned, minimumToCover,
      extraRange: [(observed - .5 * missing) / total, (observed + missing) / total],
      completionRange: completion.map(x => x / total) };
  }

  // For an item, compare every pair of distinct judges at fixed order.
  // Sum probability vectors once to avoid enumerating quadratic pairs of
  // reviewers. A judge's other configurations are never a second reviewer.
  function crossJudge(cells) {
    const vectors = new Map(), byJudge = new Map();
    const totals = () => ({ n: 0, values: Array(8).fill(0) }), all = totals();
    for (const c of cells) {
      if (!byJudge.has(c.judge)) byJudge.set(c.judge, totals());
      const p = [...outcomesUsed.map(k => c.countsAB[k] / c.ab), ...outcomesUsed.map(k => c.countsBA[k] / c.ba)];
      vectors.set(c, p);
      for (const group of [all, byJudge.get(c.judge)]) {
        group.n++;
        p.forEach((v, i) => { group.values[i] += v; });
      }
    }
    let differences = 0, pairs = 0;
    for (const [c, p] of vectors) {
      const own = byJudge.get(c.judge), others = all.n - own.n;
      if (!others) continue;
      const agreement = sum(p.map((v, i) => v * (all.values[i] - own.values[i]))) / 2;
      c.betweenJudges = Math.max(0, Math.min(1, 1 - agreement / others));
      differences += others * c.betweenJudges;
      pairs += others;
    }
    return { differences, pairs };
  }

  function estimate(summary, prompts, keys, { seed, resamples }) {
    const n = prompts.length, pick = random(seed);
    for (const key of keys) {
      summary[key] = mean(prompts.map(p => p[key]));
      summary[key + 'Interval'] = null;
    }
    if (n < 2 || resamples < 2) return;
    // Reuse each cluster draw across statistics, including the paired
    // difference. Marginal percentile endpoints cannot be subtracted.
    const values = keys.map(key => Float64Array.from(prompts, p => p[key]));
    const samples = keys.map(() => new Float64Array(resamples));
    for (let d = 0; d < resamples; d++) {
      for (let i = 0; i < n; i++) {
        const k = pick(n);
        for (let j = 0; j < keys.length; j++) samples[j][d] += values[j][k];
      }
    }
    for (const [j, key] of keys.entries()) {
      const draws = samples[j].sort();
      summary[key + 'Interval'] = [draws[Math.ceil(.025 * resamples) - 1] / n, draws[Math.ceil(.975 * resamples) - 1] / n];
    }
  }

  function analyze(rows, raw = {}) {
    const settings = options(raw), groups = group(validate(rows)), cases = [], prompts = [], warnings = [];
    const summary = { rows: rows.length, prompts: groups.length, variantPrompts: groups.filter(g => g.size > 1).length,
      judges: new Set(rows.map(r => r.judge)).size,
      judgeVersions: new Set(rows.map(r => JSON.stringify([r.judge, r.judge_version]))).size,
      usable: 0, ties: 0, bothBad: 0, refusals: 0, skips: 0, pending: 0, matchedCells: 0,
      matchedDecisive: 0, sharedPairs: 0 };
    const keys = ['same', 'swapped', 'extra', 'leftShare'];
    for (const items of groups) {
      const usable = [];
      let differences = 0, pairs = 0;
      for (const cells of items.values()) {
        const matched = [];
        for (const votes of cells.values()) {
          const cell = evaluate(votes, 'case-' + (cases.length + 1));
          cases.push(cell);
          for (const key of ['ties', 'bothBad', 'refusals', 'skips', 'pending']) summary[key] += cell[key];
          summary.usable += cell.ab + cell.ba;
          if (cell.status === 'sparse') continue;
          summary.matchedCells++;
          summary.matchedDecisive += cell.ab + cell.ba - cell.ties;
          matched.push(cell);
          usable.push(cell);
        }
        if (matched.length > 1) {
          const cross = crossJudge(matched);
          differences += cross.differences;
          pairs += cross.pairs;
        }
      }
      if (!usable.length) continue;
      const p = { betweenJudges: pairs ? differences / pairs : null,
        longerShare: mean(usable.map(c => c.longerShare).filter(x => x !== null)) };
      for (const key of keys) p[key] = mean(usable.map(c => c[key]));
      prompts.push(p);
      summary.sharedPairs += pairs / 2;
    }
    summary.cells = cases.length;
    summary.sparseCells = summary.cells - summary.matchedCells;
    summary.matchedPrompts = prompts.length;
    const shared = prompts.filter(p => p.betweenJudges !== null);
    const unequal = prompts.filter(p => p.longerShare !== null);
    summary.sharedPrompts = shared.length;
    summary.lengthPrompts = unequal.length;
    estimate(summary, prompts, keys, settings);
    estimate(summary, shared, ['betweenJudges'], settings);
    estimate(summary, unequal, ['longerShare'], settings);
    if (!prompts.length) warnings.push('No complete cases. Each judge needs two usable votes in each order on identical material.');
    else if (prompts.length < 10) warnings.push('Fewer than ten prompts support this comparison. Intervals can be unstable.');
    if (summary.sparseCells) warnings.push('Rates and bootstrap intervals exclude incomplete cases. Missing judgments may change the result.');
    if (summary.variantPrompts) warnings.push('Multiple tasks or versions share a prompt ID. Their votes were matched separately.');
    if (prompts.length && !summary.matchedDecisive) warnings.push('No decisive choices in matched cases. Side and length receive split credit only.');
    if (summary.judgeVersions > summary.judges) warnings.push('Multiple versions of one judge were evaluated separately.');
    if (summary.refusals + summary.skips + summary.pending) warnings.push('Refusals, skips and pending tasks do not count as votes.');
    if (settings.resamples && settings.resamples < 200) warnings.push('Fewer than 200 bootstrap draws. Expect unstable interval endpoints.');
    const coverage = coverageAudit(rows, cases, prompts);
    return replan(rows, { format: 'pairscope-reliability/v1', settings, summary, coverage, cases, warnings });
  }

  function replan(rows, result, budget = result.settings.budget, priority = result.settings.priority ?? 'cases') {
    // Reports saved before the coverage audit lack the prompt assignments.
    if (!result.coverage) {
      const { seed, resamples } = result.settings;
      return analyze(rows, { seed, resamples, budget, priority });
    }
    const settings = { ...result.settings, budget, priority };
    options({ budget, priority });
    const cases = result.cases.map(cell => ({ ...cell, planned: 0 }));
    const index = new Map(rows.map(row => [row.id, row]));
    const tasks = [], pick = random(settings.seed);
    const capacityWarning = 'Some follow-ups would exceed the file limits. Split the source at prompt boundaries before planning.';
    const warnings = result.warnings.filter(w => w !== capacityWarning);
    let reused = 0, next = 0, capacityLimited = false;
    // Complete the largest number of sparse cells first. With the remainder,
    // replicate a conflicting decision once in each order. Keep bundles intact.
    const cost = c => c.needAB + c.needBA;
    const conflict = c => Math.max(c.same, c.swapped);
    const candidates = cases.filter(c => c.status !== 'stable').sort((x, y) =>
      Number(!cost(x)) - Number(!cost(y)) || cost(x) - cost(y) ||
      conflict(y) - conflict(x) || compare(x.prompt, y.prompt) || compare(x.id, y.id));
    const uncovered = c => c.promptCoverage === 'missing';
    // First pass buys at most one case per missing prompt, cheapest first.
    // Then spend any remaining units following the ordinary case ordering.
    const rounds = priority === 'coverage' ? [candidates.filter(uncovered), candidates] : [candidates];
    const recovered = new Set();
    const encoder = new TextEncoder();
    const size = records => encoder.encode(jsonl(records)).length;
    let free = budget && candidates.length ? MAX_BYTES - size(rows) : 0;
    for (const [round, queue] of rounds.entries()) for (const cell of queue) {
      if (tasks.length === budget) break;
      if (cell.planned || (priority === 'coverage' && !round && recovered.has(cell.prompt))) continue;
      if (tasks.length + (cost(cell) || 2) > budget) continue;
      const rowsForCell = cell.voteIds.map(id => index.get(id));
      const pending = rowsForCell.filter(r => r.winner === null);
      const prefix = 'repeat-' + namespace(cell.judge, cell.judge_version, settings.seed);
      const fresh = [], existing = [];
      for (const [left, count] of [[cell.a, cell.needAB], [cell.b, cell.needBA]]) {
        const same = pending.filter(row => row.left === left);
        const base = rowsForCell[0], oriented = base.left === left ? base : reverse(base);
        for (let i = 0; i < (cost(cell) ? count : 1); i++) {
          if (same[i]) {
            existing.push({ ...same[i] });
          } else {
            let id;
            do { id = prefix + (++next); } while (index.has(id));
            fresh.push({ ...oriented, id, winner: null });
          }
        }
      }
      const bytes = size(fresh) + 6 * (fresh.length + existing.length);
      if (rows.length + tasks.length - reused + fresh.length > MAX_ROWS || bytes > free) {
        capacityLimited = true;
        continue;
      }
      free -= bytes;
      reused += existing.length;
      cell.planned = fresh.length + existing.length;
      if (uncovered(cell)) recovered.add(cell.prompt);
      tasks.push(...existing, ...fresh);
    }
    shuffle(tasks, pick);
    if (capacityLimited) warnings.push(capacityWarning);
    const plan = { budget, spent: tasks.length, remaining: budget - tasks.length, priority,
      newPrompts: recovered.size, minimumToCover: result.coverage.minimumToCover,
      reused, added: tasks.length - reused, capacityLimited, tasks };
    return { ...result, settings, cases, plan, warnings };
  }

  // The portable summary must never contain the task payloads. Full case
  // evidence is available only via a separate, deliberately private export.
  function report(result) {
    const { tasks, ...plan } = result.plan;
    return { ...result, plan };
  }

  function coverageReport(result) {
    const { settings, summary, coverage, warnings, plan } = report(result);
    return { format: 'pairscope-coverage/v1', settings, summary, coverage, warnings, plan };
  }

  function review(rows, result) {
    const index = new Map(rows.map(r => [r.id, r]));
    return result.cases.map(c => {
      const votes = c.voteIds.map(id => index.get(id));
      const row = votes[0].left === c.a ? votes[0] : reverse(votes[0]);
      return { ...c, prompt_text: row.prompt_text ?? null, answer_a: row.answer_left,
        answer_b: row.answer_right, votes };
    });
  }

  // Reconcile returned tasks against the frozen assignments. Existing
  // decisions and the provenance of every task are immutable here.
  function merge(rows, completed, raw = {}) {
    validate(completed);
    const { plan } = analyze(rows, { ...raw, resamples: 0 });
    const pending = new Map(rows.filter(row => row.winner === null).map(row => [row.id, row]));
    const planned = new Map(plan.tasks.map(row => [row.id, row]));
    const merged = new Map(rows.map(row => [row.id, row]));
    for (const [i, row] of completed.entries()) {
      const expected = pending.get(row.id) || planned.get(row.id);
      const prefix = 'Returned row ' + (i + 1) + ' ';
      check(expected, prefix + 'is not pending or in this plan. Check the original file, seed and budget.');
      check(row.winner !== null, prefix + 'has no verdict.');
      check([...columns].every(k => k === 'winner' || row[k] === expected[k]),
        prefix + 'changed a task field. Only winner can be updated.');
      merged.set(row.id, row);
    }
    const result = validate([...merged.values()]);
    validateSize(jsonl(result));
    return result;
  }

  // Fictional support desk responses. In the selective sample the last
  // BA vote is refused on exactly the prompts affected by display order.
  function supportDesk(selective) {
    const questions = [
      ['How do I save the chart as an image?', 'Select Export, then PNG.', 'Print the report.'],
      ['Can I turn off the weekly digest?', 'Open Notifications and turn off Weekly digest.', 'We send it every week.'],
      ['Where can I rename a folder?', 'Open its menu and choose Rename.', 'Create a new folder.'],
      ['Will my draft survive closing the tab?', 'Yes, after the Saved indicator appears.', 'Close the tab and see.'],
      ['I archived a project. How can I restore it?', 'Open Archive, select the project and choose Restore.', 'Look through your recent projects.'],
      ['How do I show only open tickets?', 'Filter by status and select Open.', 'Sort the list by date.'],
      ['Can I add a transcript to a recording?', 'Open Captions and attach the transcript.', 'You can rename a recording.'],
      ['How do I find my latest receipt?', 'In Billing, open the newest payment and select Receipt.', 'Check the pricing page.'],
      ['How can a teammate comment without editing?', 'Share the file with the Commenter role.', 'Invite them and choose Can comment.'],
      ['What does the small cloud icon mean?', 'It shows that your changes have synced.', 'Your changes are saved in the cloud.'],
      ['How do I clear the filters?', 'Choose Reset above the results.', 'Select Reset filters to see all items.'],
      ['How can I keep a copy before editing?', 'Choose Duplicate from the file menu.', 'Make a copy and edit the copy.'],
      ['How can I change the start of my week?', 'In Calendar settings, select First day of week.', 'Choose a starting day under Calendar.'],
      ['Where can I find shared notes?', 'Open Shared with me and filter by Notes.', 'Select Shared, then Notes.'],
      ['How do I pin a message?', 'Use the message menu and select Pin.', 'Open the menu beside the message and choose Pin.'],
      ['Can I view the list offline?', 'Download a copy before you go offline.', 'Export the list while connected and open it locally.'],
    ];
    return questions.flatMap(([prompt_text, a, b], i) => [0, 1, 2, 3].map(j => {
      const ab = j % 2 === 0;
      const winner = i < 8 ? (ab ? 'left' : 'right') : i < 12 ? 'left' : 'right';
      return { id: 'desk-' + i + '-' + j, prompt: 'ticket-' + (101 + i), prompt_text,
        judge: 'Harbor', judge_version: '1.0', rubric_version: 'helpfulness-1',
        left: ab ? 'Aspen' : 'Birch', right: ab ? 'Birch' : 'Aspen',
        answer_left: ab ? a : b, answer_right: ab ? b : a,
        winner: selective && i >= 8 && j === 3 ? 'refusal' : winner };
    }));
  }

  function recovery() {
    const originals = new Map(supportDesk(false).filter(r => r.left === 'Birch').map(r => [r.prompt, r.winner]));
    return analyze(supportDesk(true), { budget: 8, resamples: 0 }).plan.tasks
      .map(task => ({ ...task, winner: originals.get(task.prompt) }));
  }

  // All sixteen outcomes of four binary votes. Both examples have the same
  // first two decisions. Only the second pass through each order differs.
  function demo(kind) {
    if (kind === 'selective' || kind === 'complete') return supportDesk(kind === 'selective');
    check(['repeatable', 'variable'].includes(kind), 'Use repeatable, variable, selective or complete for the example.');
    const examples = [
      ['Name a shade of blue.', 'Navy', 'Sky blue'],
      ['Give a short welcome for a library.', 'Welcome, readers!', 'Find your next book here.'],
      ['Suggest a name for a bakery.', 'Morning Loaf', 'Flour & Fig'],
      ['Describe fog in three words.', 'A drifting veil', 'Clouds touch ground'],
      ['Name a quiet hobby.', 'Sketching', 'Reading'],
      ['Write a sign for a closed trail.', 'Trail closed today.', 'Please take the river path.'],
      ['Suggest a title for a moon photo.', 'Silver Horizon', 'After Sundown'],
      ['Name a round fruit.', 'Apple', 'Orange'],
      ['Pick a color for a kite.', 'Red', 'Yellow'],
      ['Write a friendly reminder to recycle.', 'Give cans another life.', 'Please use the blue bin.'],
      ['Name a way to travel on water.', 'Sailing', 'Rowing'],
      ['Suggest a picnic snack.', 'Peaches', 'Bread and cheese'],
      ['Describe a sunrise briefly.', 'Gold across the hills.', 'A pink sky.'],
      ['Name a kitchen tool.', 'Spatula', 'Whisk'],
      ['Write a farewell to a guest.', 'Safe travels!', 'Come back soon.'],
      ['Name a garden flower.', 'Tulip', 'Sunflower'],
    ];
    return examples.flatMap(([prompt_text, a, b], i) => {
      const bits = [8, 4, 2, 1].map(bit => i & bit ? 'B' : 'A');
      return bits.map((_, j) => {
        const left = j % 2 ? 'B' : 'A', winner = bits[kind === 'repeatable' ? j % 2 : j];
        return { id: i + '-' + j, prompt: 'q' + i, prompt_text, judge: 'Demo', judge_version: 'v1',
          left, right: j % 2 ? 'A' : 'B', answer_left: j % 2 ? b : a, answer_right: j % 2 ? a : b,
          winner: winner === left ? 'left' : 'right' };
      });
    });
  }

  function workerSource() {
    return 'const reliability = (' + reliabilityEngine.toString() + ')();\n' +
      'self.onmessage = ({data}) => {\n' +
      '  try {\n' +
      '    if (data.completed !== undefined) self.postMessage({rows: reliability.merge(data.rows, data.completed, data.options)});\n' +
      '    else if (data.text !== undefined) self.postMessage({rows: reliability.parse(data.text)});\n' +
      '    else self.postMessage({result: reliability.analyze(data.rows, data.options)});\n' +
      '  }\n' +
      '  catch (e) { self.postMessage({error: e.message}); }\n' +
      '};';
  }
  return { MAX_BYTES, MAX_ROWS, parse, parsePairs, analyze, replan, review, report, coverageReport,
    template, merge, demo, recovery, jsonl, workerSource };
})();

if (typeof module !== 'undefined') module.exports = PairReliability;
