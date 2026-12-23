// Classic scripts let index.html run directly from disk, including when offline.
const PairScope = (() => {
  'use strict';

  const FORMAT = 'pairscope/v1';
  const choices = ['left', 'tie', 'right', 'skip'];
  const MAX_ROWS = 2000;
  const MAX_INPUT = 8 * 1024 * 1024;
  const MAX_FILE = 16 * 1024 * 1024;
  const byteSize = text => new TextEncoder().encode(text).byteLength;

  function check(ok, message) {
    if (!ok) throw new Error(message);
  }

  function field(record, key, row, max = 100000) {
    const value = record[key];
    check(typeof value === 'string' && value.trim(), `Row ${row} needs a nonempty string for ${key}.`);
    check(value.length <= max, `Row ${row} exceeds ${max} characters for ${key}.`);
    return value;
  }

  function validate(rows) {
    check(Array.isArray(rows) && rows.length && rows.length <= MAX_ROWS,
      'Provide between 1 and 2,000 pairs.');
    const ids = new Set();
    const pairs = rows.map((row, i) => {
      const n = i + 1;
      check(row && typeof row === 'object' && !Array.isArray(row), `Row ${n} must be an object.`);
      const id = row.id === undefined ? String(n) : field(row, 'id', n, 128).trim();
      check(!ids.has(id), `Row ${n} repeats an earlier id.`);
      ids.add(id);
      const model_a = field(row, 'model_a', n, 100).trim();
      const model_b = field(row, 'model_b', n, 100).trim();
      check(model_a !== model_b, `Row ${n} needs two distinct model names.`);
      check(!i || (model_a === rows[0].model_a.trim() && model_b === rows[0].model_b.trim()),
        `Row ${n} must use the same model names and order as row 1.`);
      return { id, model_a, model_b, prompt: field(row, 'prompt', n),
        answer_a: field(row, 'answer_a', n), answer_b: field(row, 'answer_b', n) };
    });
    check(byteSize(JSON.stringify(pairs)) <= MAX_INPUT, 'The normalized data exceeds 8 MiB.');
    return pairs;
  }

  // Reproducible presentation order, not a security boundary. Mix the upper
  // bits too, so sequential IDs don't simply alternate orientations.
  function flipped(seed, id) {
    let h = 2166136261 ^ seed;
    for (let i = 0; i < id.length; i++) {
      h = Math.imul(h ^ id.charCodeAt(i), 16777619);
    }
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
    h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
    return ((h ^ (h >>> 16)) & 1) === 1;
  }

  function start(rows, seed, title = 'Imported comparison') {
    check(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff, 'Invalid session seed.');
    const pairs = validate(rows);
    return {
      format: FORMAT, title, seed, pairs, index: 0, revealed: false,
      reviews: pairs.map(() => ({ choice: null, note: '', afterReveal: false })),
    };
  }

  function restore(data) {
    check(typeof data.title === 'string' && data.title.trim() && data.title.length <= 100,
      'Invalid session title.');
    const session = start(data.pairs, data.seed, data.title);
    check(Number.isInteger(data.index) && data.index >= 0 && data.index < session.pairs.length &&
      typeof data.revealed === 'boolean', 'Invalid session position or visibility.');
    check(Array.isArray(data.reviews) && data.reviews.length === data.pairs.length,
      'Expected one review per pair.');
    session.index = data.index;
    session.revealed = data.revealed;
    session.reviews = data.reviews.map((review, i) => {
      check(review && (review.choice === null || choices.includes(review.choice)) &&
        typeof review.note === 'string' && byteSize(JSON.stringify(review.note)) <= 3072 &&
        typeof review.afterReveal === 'boolean' && (!review.afterReveal || data.revealed),
      `Invalid review for row ${i + 1}.`);
      return { choice: review.choice, note: review.note, afterReveal: review.afterReveal };
    });
    return session;
  }

  function parse(input, seed) {
    check(typeof input === 'string' && byteSize(input) <= MAX_FILE, 'Files must be at most 16 MiB.');
    const source = input.trim();
    check(source, 'Choose a nonempty file.');
    let data;
    try {
      data = JSON.parse(source);
    } catch {
      check(!source.startsWith('['), 'Invalid JSON array. Check brackets and commas.');
      data = source.split('\n').flatMap((line, i) => {
        if (!line.trim()) return [];
        try { return [JSON.parse(line)]; }
        catch { throw new Error(`Invalid JSON on line ${i + 1}. Use one object per line in JSONL.`); }
      });
    }
    if (data?.format === FORMAT) return restore(data);
    return start(Array.isArray(data) ? data : [data], seed);
  }

  function sides(session, index = session.index) {
    const pair = session.pairs[index];
    const [left, right] = flipped(session.seed, pair.id) ? ['b', 'a'] : ['a', 'b'];
    return { left, right };
  }

  function vote(session, choice) {
    check(choice === null || choices.includes(choice), 'Unknown choice.');
    const review = session.reviews[session.index];
    review.choice = choice;
    review.afterReveal = session.revealed;
  }

  function nextOpen(session) {
    const { reviews, index } = session;
    for (let step = 1; step <= reviews.length; step++) {
      const i = (index + step) % reviews.length;
      if (!reviews[i].choice) return i;
    }
    return -1;
  }

  function winner(session, i) {
    const { choice } = session.reviews[i];
    return (choice === 'left' || choice === 'right') ? sides(session, i)[choice] : null;
  }

  function summarize(session) {
    const stats = { left: 0, right: 0, tie: 0, skip: 0, open: 0, a: 0, b: 0, afterReveal: 0 };
    session.reviews.forEach(({ choice, afterReveal }, i) => {
      stats[choice ?? 'open']++;
      if (choice && afterReveal) stats.afterReveal++;
      const model = winner(session, i);
      if (model) stats[model]++;
    });
    stats.decided = stats.left + stats.right;
    stats.judged = stats.decided + stats.tie;
    stats.reviewed = stats.judged + stats.skip;
    return stats;
  }

  function report(session) {
    check(session.revealed, 'Reveal model names before exporting judgments.');
    return session.pairs.map((pair, i) => {
      const { choice, note, afterReveal } = session.reviews[i];
      const { left, right } = sides(session, i);
      const model = winner(session, i);
      return { id: pair.id, seed: session.seed, left_model: pair['model_' + left],
        right_model: pair['model_' + right], choice, winner: model ? pair['model_' + model] : null,
        note, after_reveal: afterReveal };
    });
  }

  return { MAX_FILE, byteSize, start, parse, sides, vote, nextOpen, summarize, report };
})();

if (typeof module !== 'undefined') module.exports = PairScope;
