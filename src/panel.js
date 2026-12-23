// Compare completed or partial sessions by model identity, never by screen side.
const PairPanel = (() => {
  'use strict';
  const engine = typeof module === 'undefined' ? PairScope : require('./session.js');
  const MAX_SESSIONS = 20;
  const MAX_BYTES = 32 * 1024 * 1024;
  const MAX_PROMPTS = 2000;
  const BOOTSTRAP_SEED = 171021;
  const labels = ['a', 'tie', 'b'];
  const mean = values => values.reduce((sum, x) => sum + x, 0) / values.length;
  const chooseTwo = n => n * (n - 1) / 2;

  // Resample whole prompt rows. Multiple votes about one question travel together.
  // The fixed seed and sorted inputs make the interval independent of row order.
  function interval(margins, count = 2000) {
    if (margins.length < 2 || !count) return null;
    const values = [...margins].sort((a, b) => a - b);
    const samples = new Float64Array(count);
    let state = BOOTSTRAP_SEED;
    for (let draw = 0; draw < count; draw++) {
      let sum = 0;
      for (let i = 0; i < values.length; i++) {
        // Park–Miller generator, exact products within JS safe integers.
        state = state * 48271 % 2147483647;
        sum += values[Math.floor(state / 2147483647 * values.length)];
      }
      samples[draw] = sum / values.length;
    }
    samples.sort();
    return [samples[Math.ceil(.025 * count) - 1], samples[Math.ceil(.975 * count) - 1]];
  }

  function tally(row) {
    const counts = { a: 0, tie: 0, b: 0, skipped: 0, open: 0, afterReveal: 0, absent: 0 };
    for (const cell of row.cells) counts[cell?.category ?? 'absent']++;
    const votes = counts.a + counts.tie + counts.b;
    const categories = labels.filter(k => counts[k]);
    return {
      counts, votes,
      outcome: votes < 2 ? 'sparse' : categories.length > 1 ? 'split' : 'unanimous',
      comparisons: chooseTwo(votes),
      agreements: labels.reduce((sum, k) => sum + chooseTwo(counts[k]), 0),
      margin: votes ? (counts.a - counts.b) / votes : null,
    };
  }

  function summarize(rows, resamples) {
    const total = { prompts: rows.length, shared: 0, split: 0, votes: 0, skipped: 0,
      open: 0, afterReveal: 0, absent: 0, agreements: 0, comparisons: 0, a: 0, b: 0, tie: 0 };
    const margins = [];
    for (const row of rows) {
      if (row.votes >= 2) total.shared++;
      if (row.outcome === 'split') total.split++;
      total.votes += row.votes;
      total.agreements += row.agreements;
      total.comparisons += row.comparisons;
      for (const [key, value] of Object.entries(row.counts)) total[key] += value;
      if (row.margin !== null) margins.push(row.margin);
    }
    return { ...total, scored: margins.length,
      agreement: total.comparisons ? total.agreements / total.comparisons : null,
      margin: margins.length ? mean(margins) : null,
      interval: interval(margins, resamples) };
  }

  function analyze(inputs, { resamples = 2000 } = {}) {
    if (!Array.isArray(inputs) || inputs.length < 2 || inputs.length > MAX_SESSIONS)
      throw new Error('Choose 2–20 saved session files together.');
    if (!Number.isInteger(resamples) || resamples < 0 || resamples > 10000)
      throw new Error('Use 0 to 10,000 bootstrap samples.');
    const seenSeeds = new Map();
    const index = new Map();
    const prompts = new Map();
    const repeated = new Set();
    const reviewers = [];
    let models;
    let bytes = 0;
    for (let r = 0; r < inputs.length; r++) {
      const text = typeof inputs[r] === 'string' ? inputs[r] : JSON.stringify(inputs[r]);
      const reviewer = 'R' + (r + 1);
      if (typeof text !== 'string') throw new Error(reviewer + ' is missing a saved session.');
      bytes += engine.byteSize(text);
      if (bytes > MAX_BYTES) throw new Error('Together the files must be at most 32 MiB.');
      let session;
      // Reject bare prompt files even if parse() could start a new review from one.
      try { session = engine.parse(text, undefined); }
      catch (error) { throw new Error(reviewer + ' needs a downloaded session. ' + error.message); }
      if (seenSeeds.has(session.seed))
        throw new Error(reviewer + ' repeats the seed of ' + seenSeeds.get(session.seed) +
          '. Keep one copy of a session and start each review independently.');
      seenSeeds.set(session.seed, reviewer);
      const { model_a, model_b } = session.pairs[0];
      models ??= [model_a, model_b];
      const reversed = model_a === models[1] && model_b === models[0];
      if (!reversed && (model_a !== models[0] || model_b !== models[1]))
        throw new Error(reviewer + ' has a different pair of models.');
      const stats = { reviewer, judged: 0, skipped: 0, open: 0, afterReveal: 0, assigned: session.pairs.length };
      reviewers.push(stats);

      session.pairs.forEach((pair, i) => {
        const { id, prompt } = pair;
        const a = reversed ? pair.answer_b : pair.answer_a;
        const b = reversed ? pair.answer_a : pair.answer_b;
        let row = index.get(id);
        if (!row) {
          if (index.size === MAX_PROMPTS) throw new Error('The combined set exceeds 2,000 distinct prompt IDs.');
          row = { id, prompt, a, b, cells: Array(inputs.length).fill(null) };
          index.set(id, row);
          if (prompts.has(prompt)) {
            repeated.add(prompts.get(prompt));
            repeated.add(id);
          } else prompts.set(prompt, id);
        } else if (row.prompt !== prompt || row.a !== a || row.b !== b) {
          throw new Error(reviewer + ' row ' + (i + 1) +
            ' reuses an ID with different prompt or answer text. Check IDs and dataset versions.');
        }
        const { choice, afterReveal, note } = session.reviews[i];
        const shown = engine.sides(session, i);
        const left = pair['model_' + shown.left] === models[0] ? 'a' : 'b';
        const side = shown[choice];
        const outcome = side ? (pair['model_' + side] === models[0] ? 'a' : 'b')
          : choice === 'skip' ? 'skipped' : choice === 'tie' ? 'tie' : 'open';
        const category = choice && afterReveal ? 'afterReveal' : outcome;
        row.cells[r] = { category, outcome, note, left };
        stats[labels.includes(category) ? 'judged' : category]++;
      });
    }
    const rows = [...index.values()].map(row => ({
      ...row, ...tally(row), repeated: repeated.has(row.id),
    }));
    return { models, reviewers, rows, repeated: repeated.size, resamples, summary: summarize(rows, resamples) };
  }

  // Deliberately omit text, free-form notes, source filenames and session seeds.
  function report(panel) {
    return { format: 'pairscope-panel/v1', models: { a: panel.models[0], b: panel.models[1] },
      reviewers: panel.reviewers, summary: panel.summary,
      bootstrap: { unit: 'prompt', seed: BOOTSTRAP_SEED, resamples: panel.resamples, level: .95 },
      rows: panel.rows.map(({ id, outcome, repeated, counts, comparisons, agreements, margin, cells }) => ({
        id, outcome, repeated, counts, comparisons, agreements, margin,
        decisions: cells.map(cell => cell?.category ?? 'absent'),
      })) };
  }

  return { analyze, interval, report, MAX_BYTES, MAX_SESSIONS };
})();

if (typeof module !== 'undefined') module.exports = PairPanel;
